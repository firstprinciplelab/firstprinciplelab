# **RawNode Redis — Observability Documentation**

## **CHAPTER 13 — Performance, Cardinality, Memory, and Operational Tuning**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/core/connection.js`, `src/redis/dispatch/CommandTicket.js`, `src/redis/dispatch/WireReplyQueue.js`, `src/redis/utils/queue.js`, `src/redis/config/options.js`, `package.json`
> Source status: Current source verified for this chapter. 

# **1. Introduction**

RawNode Redis Observability performs synchronous, in-process work.

Its performance profile is determined primarily by:

```txt
metric-name and label normalization
metric-series cardinality
histogram bucket count
diagnostic record rate
retained flight-record payload size
snapshot frequency
Prometheus formatting frequency
AsyncLocalStorage usage
health-report frequency
pending-queue size during tombstone scans
```

The subsystem creates no background exporter, monitoring thread, worker pool, file writer, or network collector. Work occurs when application or current client integration code explicitly invokes an observability method.

The most important distinction is between:

```txt
instrumentation work
```

performed on operation paths, and:

```txt
report-generation work
```

performed when snapshots, Prometheus text, or health reports are requested.

```txt
operation path
    │
    ├─► metric normalization and Map mutation
    ├─► optional diagnostic-record append
    └─► optional async-context lookup

report path
    │
    ├─► clone current metric series
    ├─► collect recent event references
    ├─► scan health inputs
    └─► build complete Prometheus text
```

> **Performance boundary**
>
> This chapter documents source-visible algorithms, allocations, retained structures, and current client integration. It does not establish a throughput, latency, heap-size, or event-loop-delay guarantee.

---

# **2. What Performance Problem Does This Subsystem Solve?**

Observability must retain useful operational state without itself becoming an uncontrolled source of latency or memory growth.

## **2.1 Challenge 1 — Instrumentation runs alongside application work**

Metric updates and diagnostic recording are synchronous.

Every operation that records a labeled metric can perform:

* Metric-name normalization.
* Label-key enumeration and sorting.
* Label-value conversion.
* Internal series-key construction.
* Cardinality admission.
* Map lookup or mutation.

This work occurs in the caller’s current execution stack.

## **2.2 Challenge 2 — Labels can create unbounded identities**

A metric family with one stable label set occupies one registry entry.

The same metric with thousands of distinct request IDs can occupy thousands of entries.

```txt
commands_total{command="GET"}
commands_total{command="SET"}
commands_total{requestId="req-1"}
commands_total{requestId="req-2"}
...
```

`maxSeries` can bound admitted entry count when it resolves to a valid finite value, but it does not limit label length or the memory size of each entry.

## **2.3 Challenge 3 — Histograms retain more state per series**

A histogram entry owns:

* One boundary array.
* One count array with an additional overflow position.
* A sum.
* A total observation count.
* A normalized name and labels.
* An internal series-key string.

Snapshotting a histogram copies both arrays.

Prometheus formatting expands every boundary into another output line.

## **2.4 Challenge 4 — Bounded record count does not guarantee bounded bytes**

`FlightRecorder.limit` constrains the number of retained event objects.

Each event can still retain an arbitrarily large `data` object graph by reference.

## **2.5 Challenge 5 — Reporting can be more expensive than mutation**

A metric update touches one series.

A snapshot clones every current series.

Prometheus formatting traverses the complete snapshot and builds one complete string.

A health snapshot can inspect connection state and scan the complete pending queue more than once.

---

# **The subsystem exposes explicit controls rather than hidden adaptive behavior.**

## **✓ Shared metric-series admission**

`maxSeries` limits newly admitted counter, gauge, and histogram entries under a valid finite configuration.

## **✓ Fixed-capacity flight history**

`FlightRecorder` overwrites the oldest retained event after its configured capacity is reached.

## **✓ Pull-based reports**

Snapshots and text are generated only when requested.

## **✓ Component-level reset and clear**

Metric state and diagnostic history can be managed independently.

## **✓ No background exporter overhead**

No observability task runs periodically unless application or current client integration code invokes it.

---

# **3. Source-Visible Performance Model**

The observability subsystem is built around ordinary JavaScript objects, arrays, Maps, strings, and `AsyncLocalStorage`.

```txt
RedisObservability
│
├─ AsyncLocalStorage
│
├─ RedisMetrics
│  ├─ Map: counters
│  ├─ Map: gauges
│  └─ Map: histograms
│
├─ FlightRecorder
│  └─ fixed-length ring array
│
└─ report generation
   ├─ cloned snapshot objects
   └─ complete Prometheus string
```

## **3.1 Synchronous APIs**

These APIs perform their source-visible work synchronously:

```txt
RedisMetrics.inc()
RedisMetrics.set()
RedisMetrics.add()
RedisMetrics.observe()
RedisMetrics.snapshot()
RedisMetrics.reset()

FlightRecorder.record()
FlightRecorder.recent()
FlightRecorder.snapshot()
FlightRecorder.clear()

RedisContext.run()
RedisContext.enter()
RedisContext.get()
RedisContext.bind()

RedisHealth.liveness()
RedisHealth.readiness()
RedisHealth.dependency()
RedisHealth.pressure()
RedisHealth.snapshot()

formatPrometheus()
```

`RedisObservability.run()` can return a Promise when its callback returns a Promise, but establishing the context delegates synchronously to `AsyncLocalStorage.run()`.

## **3.2 No internal scheduling**

The six observability modules create no:

```txt
setTimeout()
setInterval()
process.nextTick()
queueMicrotask()
worker thread
socket callback
```

`RedisMetrics.startTimer()` captures `performance.now()` and returns a closure. It does not schedule execution.

## **3.3 Process-local state**

Every instance retains state in its owning JavaScript process.

There is no built-in:

* Shared memory.
* Cross-process aggregation.
* Worker-thread aggregation.
* Remote metrics store.
* Durable flight-record store.
* Prometheus push path.

---

# **4. Source-Level Cost Summary**

The following table describes source-visible work. JavaScript engine implementation details—particularly exact `Map`, array, string, and garbage-collection costs—are external runtime behavior.

| API or path                       | Source-visible work                                                  | Retained allocation                       | Report-time allocation                      |
| --------------------------------- | -------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------- |
| `RedisMetrics.inc()`              | Normalize name/labels, build key, admission check, Map lookup/update | Counter entry when new                    | None                                        |
| `RedisMetrics.set()`              | Normalize name/labels, build key, admission check, replace Map entry | New gauge entry on every admitted call    | None                                        |
| `RedisMetrics.add()`              | Normalize name/labels, build key, admission check, Map lookup/update | Gauge entry when new                      | None                                        |
| `RedisMetrics.observe()`          | Normalize identity, find matching bucket, update counts/sum/count    | Histogram arrays when series is new       | None                                        |
| `RedisMetrics.startTimer()`       | Capture `performance.now()`, allocate closure                        | Closure retains registry/name/labels      | Later closure call performs `observe()`     |
| `RedisMetrics.snapshot()`         | Traverse every series and clone entries                              | None added to registry                    | Complete cloned registry                    |
| `FlightRecorder.record()`         | Create/freeze event, assign one ring slot                            | One retained event until overwrite/clear  | None                                        |
| `FlightRecorder.recent()`         | Walk newest-first until limit or retained history is exhausted       | None                                      | New array of event references               |
| `FlightRecorder.snapshot()`       | Create metadata and call `recent()`                                  | None                                      | New object and event-reference array        |
| `RedisObservability.record()`     | Read context, shallow-spread payload, delegate to recorder           | Recorder event when enabled               | Temporary payload wrapper                   |
| `RedisObservability.snapshot()`   | Snapshot metrics, snapshot flight, read context                      | None                                      | Combined report and component reports       |
| `RedisObservability.prometheus()` | Snapshot all metrics, then format all entries                        | None                                      | Metric snapshot, line strings, final string |
| `RedisContext.run()`              | Copy parent and child top-level properties, freeze result            | Store association for active async scope  | New merged object                           |
| `RedisContext.bind()`             | Allocate context-capturing closure                                   | Closure retains function/context/instance | A new merged context on every invocation    |
| `RedisHealth.pressure()`          | Build connection snapshot, read ratios, scan tombstones              | None                                      | New connection and pressure reports         |
| `RedisHealth.snapshot()`          | Run four report methods; pressure is calculated twice                | None                                      | Multiple fresh report objects               |
| `formatPrometheus()`              | Traverse all entries and histogram buckets                           | None                                      | Line array, escaped labels, final string    |

---

# **5. `RedisMetrics` Mutation Hot Path**

Every enabled metric mutation begins by constructing a normalized identity.

```txt
caller name + caller labels
           │
           ▼
sanitize metric name
           │
           ▼
sort and normalize labels
           │
           ▼
construct key string
           │
           ▼
admit or reject new identity
           │
           ▼
update target Map
```

## **5.1 Metric-name normalization**

Every enabled mutation calls:

```js
String(name || 'metric')
  .replace(/[^a-zA-Z0-9_:]/g, '_');
```

It then performs a prefix check:

```js
raw.startsWith(`${prefix}_`)
```

and may construct another prefixed string.

The work scales with the supplied name length.

## **5.2 Label normalization**

For an object label set containing `K` own enumerable string keys, the source performs:

1. `Object.keys(labels)`.
2. Default JavaScript sorting of those keys.
3. One property read per key.
4. Filtering of `undefined`, `null`, and `''`.
5. Label-key sanitization.
6. `String(value)` conversion.
7. Construction of a new object.
8. `Object.freeze()` on that normalized object.

The key-sort step grows with label count.

Label-value conversion and internal key construction also grow with the total label text length.

## **5.3 Normalization happens for existing series**

The registry does not cache a caller’s previously supplied label object.

These two calls independently normalize their inputs:

```js
metrics.inc(
  'commands_total',
  1,
  {
    command: 'GET',
  },
);

metrics.inc(
  'commands_total',
  1,
  {
    command: 'GET',
  },
);
```

The second call still:

* Enumerates label keys.
* Sorts the key list.
* Creates a normalized object.
* Freezes that object.
* Creates the series-key string.

It then finds the existing Map entry.

## **5.4 Unlabeled calls still allocate normalization state**

When labels are missing or not an object, `normalizeLabels()` returns:

```js
Object.freeze({});
```

That is a newly created empty object for the call.

An unlabeled metric avoids key sorting but does not eliminate all normalization allocation.

## **5.5 Series-key construction**

The source constructs an internal key from:

```txt
normalized metric name
normalized label entries
JSON-quoted label values
```

Conceptually:

```txt
rawnode_redis_commands_total{command="GET",outcome="resolved"}
```

This key string is retained by the Map for as long as the series remains registered.

The normalized metric name and label strings are also retained in the entry.

## **5.6 Admission does not scan every series**

For a new key, `_admit()` reads:

```js
this.counters.size
+ this.gauges.size
+ this.histograms.size
```

It does not iterate through the existing entries to calculate the total.

The source-level admission path consists of:

* One target `Map.has()` check.
* Three Map-size reads.
* One comparison.
* Possibly one `droppedSeries` increment.

> ⚠️ **External JavaScript behavior**
>
> ECMAScript does not define a strict implementation-level complexity or timing guarantee for `Map` operations. The current source performs no explicit full-series scan during admission.

---

# **6. Counter and Gauge Allocation Differences**

The three scalar methods do not have identical entry-allocation behavior.

| Method  | Existing series                     | New series                  |
| ------- | ----------------------------------- | --------------------------- |
| `inc()` | Mutates the retained counter entry  | Allocates one counter entry |
| `set()` | Allocates a replacement gauge entry | Allocates one gauge entry   |
| `add()` | Mutates the retained gauge entry    | Allocates one gauge entry   |

## **6.1 `set()` replaces the entry object**

Every admitted `set()` call constructs:

```js
{
  name: metric,
  labels: normalized,
  value: Number(value) || 0,
}
```

and places it in the gauge Map.

Even when the series already exists, the previous gauge entry is replaced by a new object.

## **6.2 `inc()` and `add()` reuse retained entries**

For an existing series, these methods mutate:

```js
entry.value
```

and write the same entry reference back to the Map.

They still allocate the per-call normalized-label object and series-key string before finding that entry.

## **6.3 Zero-value calls can consume capacity**

A new series is admitted before numeric conversion is applied.

These calls can create zero-valued entries:

```js
metrics.inc(
  'operations_total',
  'not-a-number',
);

metrics.set(
  'queue_depth',
  undefined,
);

metrics.add(
  'queue_depth',
  undefined,
);
```

A zero-valued entry occupies one shared series position.

---

# **7. Histogram Performance**

Histograms have distinct creation-time and observation-time costs.

## **7.1 First observation for a series**

When a histogram identity does not exist, the source performs:

```js
Array.from(buckets || DEFAULT_BUCKETS)
  .map(Number)
  .filter(Number.isFinite)
  .sort((a, b) => a - b);
```

It then allocates:

```txt
buckets array: B entries
counts array:  B + 1 entries
```

where `B` is the number of retained finite boundaries.

The source does not deduplicate equal boundaries.

## **7.2 Later observations**

After creation, later calls reuse the original bucket layout.

The method searches with:

```js
entry.buckets.findIndex(
  (boundary) => value <= boundary,
);
```

The search begins at the first boundary for every observation.

Source-level observation work is therefore proportional to the number of boundaries examined.

An overflow observation examines every finite boundary before updating the final count position.

## **7.3 Bucket count directly affects multiple costs**

Increasing `B` increases:

* Initial boundary conversion and sorting.
* Retained histogram memory.
* Per-observation search work.
* Snapshot array-copy work.
* Prometheus bucket-line count.
* Label formatting repetitions during exposition.

## **7.4 Default histogram layout**

The current default contains 14 finite boundaries:

```txt
0.0005
0.001
0.0025
0.005
0.01
0.025
0.05
0.1
0.25
0.5
1
2.5
5
10
```

Each default histogram series therefore retains:

```txt
14 boundary values
15 count values
```

## **7.5 Custom buckets are fixed at first admission**

Changing the supplied bucket list later does not resize or replace an existing histogram.

```js
metrics.observe(
  'latency',
  0.01,
  undefined,
  [0.01, 0.1],
);

metrics.observe(
  'latency',
  0.5,
  undefined,
  [1, 10, 100],
);
```

The second observation uses the original two finite boundaries.

To establish another bucket layout, the current API requires a different normalized series identity or a full registry reset before recreating the series.

---

# **8. Timer Closure Cost**

`startTimer()` performs:

```js
const started = performance.now();
```

and returns a closure.

When the closure runs, it:

1. Reads `performance.now()` again.
2. Calculates elapsed seconds.
3. Allocates a merged label object.
4. Calls `observe()`.
5. Returns elapsed seconds.

```js
const stop =
  metrics.startTimer(
    'operation_duration_seconds',
    {
      operation: 'lookup',
    },
  );

const seconds =
  stop({
    outcome: 'resolved',
  });
```

## **8.1 Base and extra-label merge**

Every timer completion constructs:

```js
{
  ...(labels || {}),
  ...(extraLabels || {}),
}
```

Extra labels replace matching base-label fields.

That merged object is then normalized again by `observe()`.

## **8.2 Disabled registry behavior**

`startTimer()` does not inspect `enabled`.

It still:

* Captures the start time.
* Allocates the closure.
* Calculates elapsed time when invoked.
* Allocates the merged-label object.
* Calls `observe()`.

The disabled `observe()` then returns before normalizing the metric identity.

Disabling metrics reduces registry work but does not turn a previously created timer closure into a no-operation function.

---

# **9. Cardinality Model**

The effective series count is:

```txt
counter entries
+
gauge entries
+
histogram entries
```

The metric type is part of the effective identity because each type has its own Map.

```txt
counter "operations"{mode="active"}
gauge   "operations"{mode="active"}
```

consume two positions.

## **9.1 Capacity is shared across all families**

One high-cardinality family can prevent later new identities in every other family from being admitted.

```txt
dynamic request labels fill counters
        │
        ▼
no capacity remains
        │
        ├─ new gauges denied
        ├─ new histograms denied
        └─ later low-cardinality counters denied
```

Existing entries continue updating after the limit is reached.

## **9.2 No priority or eviction**

The registry does not:

* Evict an old series.
* Evict a zero-valued series.
* Prefer histograms over counters.
* Reserve capacity for health metrics.
* Reserve capacity for automatic client metrics.
* Expire an inactive label set.
* Reclaim a series after a period of inactivity.

An admitted identity occupies capacity until `reset()`.

## **9.3 Rejected attempts**

Every denied new-series attempt increments:

```js
droppedSeries
```

Repeated attempts to update the same denied identity increment it repeatedly because the identity was never stored.

`droppedSeries` counts rejected attempts, not unique rejected series.

---

# **10. Exact `maxSeries` Tuning Behavior**

The constructor computes:

```js
Math.max(
  32,
  Number(options.maxSeries || 4_096),
);
```

This is not equivalent to validating a finite positive integer.

| Supplied value             |               Effective value | Operational effect                                   |
| -------------------------- | ----------------------------: | ---------------------------------------------------- |
| Omitted                    |                        `4096` | Default shared threshold                             |
| `0`                        |                        `4096` | Zero does not disable admission                      |
| Negative finite number     |                          `32` | Clamped to the minimum                               |
| Positive number below `32` |                          `32` | Clamped to the minimum                               |
| Positive integer           | Same value when at least `32` | Direct finite threshold                              |
| Positive fraction          |             Fraction retained | Can admit the mathematical ceiling number of entries |
| `Infinity`                 |                    `Infinity` | No finite entry count reaches the threshold          |
| Truthy nonnumeric string   |                         `NaN` | `total >= NaN` never rejects                         |
| Actual `NaN`               |                        `4096` | `NaN` is falsy before `Number()` is called           |

## **10.1 Finite integer configuration**

A finite integer of at least `32` produces the clearest admission policy.

The module does not validate this policy for the caller.

## **10.2 `maxSeries` is not included in snapshots**

A metrics snapshot includes:

```txt
enabled
prefix
createdAt
uptimeMs
droppedSeries
counters
gauges
histograms
```

It does not include `maxSeries`.

A caller can calculate current admitted count:

```js
const snapshot =
  metrics.snapshot();

const admittedSeries =
  snapshot.counters.length +
  snapshot.gauges.length +
  snapshot.histograms.length;
```

The configured threshold must be retained separately when utilization percentages are required.

---

# **11. Capacity Planning by Series Identity**

A capacity estimate should count normalized identities, not metric method calls.

For each metric family:

```txt
possible identities =
  distinct normalized value combinations
  across every retained label key
```

The total budget is:

```txt
sum of all counter identities
+
sum of all gauge identities
+
sum of all histogram identities
```

## **11.1 Example calculation**

Assume application instrumentation creates:

```txt
commands_total
  labels: command × outcome
  20 command values
  2 outcome values
  40 counter identities

pending_commands
  labels: queue
  3 queue values
  3 gauge identities

duration_seconds
  labels: command
  20 command values
  20 histogram identities
```

The expected admitted total is:

```txt
40 + 3 + 20 = 63 series
```

This example is a planning calculation, not a built-in preset or guarantee.

## **11.2 Dynamic identifiers**

Avoid assuming that a `maxSeries` threshold makes dynamic labels inexpensive.

Before the threshold is reached, values such as these each consume another identity:

```txt
requestId
userId
sessionId
timestamp
random token
full Redis key
error message
```

After the threshold is reached, every new attempt still performs name and label normalization before admission rejects it.

## **11.3 Normalization collisions are not a tuning mechanism**

Distinct names or keys can normalize into the same string:

```txt
cache-hit
cache.hit
cache/hit
```

all become:

```txt
cache_hit
```

This can reduce apparent identity count by merging measurements, but it is a lossy collision—not a safe cardinality optimization.

---

# **12. Current `RawNodeRedis` Automatic Series Capacity**

The current standalone client writes a fixed set of metric families, several of which use the normalized command name as a label.

## **12.1 Per-command identities**

Once every corresponding path has occurred, one distinct command label can create up to these current identities:

| Metric family                              | Possible identities per command |
| ------------------------------------------ | ------------------------------: |
| `commands_total{outcome="resolved"}`       |                               1 |
| `command_duration_seconds`                 |                     1 histogram |
| `command_errors_total{source="redis"}`     |                               1 |
| `command_errors_total{source="admission"}` |                               1 |
| `late_replies_total`                       |                               1 |
| `timeouts_total`                           |                               1 |
| `aborts_total`                             |                               1 |
| `denied_commands_total`                    |                               1 |
| **Maximum current per-command total**      |                           **8** |

These identities are created only when the corresponding path executes.

## **12.2 Fixed unlabeled identities**

The current client can also create:

```txt
pending_underflows_total
pending_commands
tombstones
oldest_tombstone_age_seconds
tombstone_pressure_total
```

This adds up to five fixed identities when all paths have occurred.

## **12.3 Example client-capacity estimate**

With 20 distinct command labels and every current per-command path represented:

```txt
20 × 8 + 5 = 165 identities
```

A registry configured below that value cannot retain every one of those possible identities simultaneously.

Manual application metrics use the same registry and compete for the same budget.

## **12.4 Automatic command labels are not context labels**

The current client uses labels such as:

```txt
command
source
outcome
```

It does not automatically add:

```txt
requestId
tenantId
jobId
```

from `runWithContext()`.

This avoids automatic per-request metric cardinality, although custom application code can still add such labels directly.

---

# **13. `RedisMetrics` Memory Model**

Each admitted scalar series retains approximately this source-visible structure:

```txt
Map key string
metric-name string
frozen normalized label object
label-key and label-value strings
entry object
numeric value
```

Each histogram additionally retains:

```txt
boundary array
count array
sum
observation count
```

Exact byte usage depends on the JavaScript engine.

## **13.1 Internal key duplication**

Series identity is represented both by:

* The Map key string.
* The entry’s normalized `name`.
* The entry’s normalized `labels`.

The source does not store only one canonical serialized representation.

## **13.2 Label length is unbounded by this class**

`maxSeries` limits entry count when effective.

It does not limit:

```txt
metric-name length
label-key length
label-value length
internal key-string length
histogram boundary count
```

A small series count can therefore retain substantial string or array data.

## **13.3 Histogram arrays are per series**

Each new histogram creates its own boundary and count arrays.

The default frozen `DEFAULT_BUCKETS` array is not retained directly as the histogram entry’s boundary array; `Array.from()` creates a new array.

## **13.4 No inactive-series reclamation**

Series remain in their Maps until `reset()`.

Setting a gauge to zero does not release its entry.

---

# **14. Snapshot Allocation**

`RedisMetrics.snapshot()` traverses every current entry.

## **14.1 Counter and gauge cloning**

For each counter or gauge, it creates:

```js
{
  ...entry,
  labels: {
    ...entry.labels,
  },
}
```

The result includes:

* One new entry object.
* One new labels object.

## **14.2 Histogram cloning**

For each histogram, it creates:

* One new entry object.
* One new labels object.
* One copied boundary array.
* One copied count array.

## **14.3 Snapshot cost model**

Let:

```txt
C = counter series count
G = gauge series count
H = histogram series count
Bh = boundary count for histogram h
```

The snapshot traverses:

```txt
C counter entries
G gauge entries
H histogram entries
ΣBh histogram boundaries
Σ(Bh + 1) histogram count positions
```

## **14.4 Snapshots can temporarily duplicate registry data**

While a snapshot remains reachable, memory can contain both:

```txt
live registry state
+
complete cloned snapshot state
```

A Prometheus call adds line strings and the final output string on top of that.

## **14.5 Reset and old snapshots**

`reset()` clears registry Maps but does not invalidate older snapshots.

Application-held snapshots remain reachable until the application releases them.

---

# **15. `FlightRecorder` Append Performance**

`FlightRecorder.record()` performs a fixed sequence of operations:

1. Check `enabled`.
2. Increment `sequence`.
3. Normalize `type`.
4. Read `Date.now()`.
5. Allocate one event object.
6. Freeze the event wrapper.
7. Assign one array slot.
8. Advance the cursor modulo `limit`.
9. Increase `size` until capacity is reached.

The ring does not shift existing entries.

Its source-level append path is constant with respect to retained event count.

## **15.1 Overwrite rather than growth**

After:

```txt
size === limit
```

the next event overwrites the oldest ring slot.

The backing array does not grow as more records are written.

## **15.2 Constructor allocation**

For a positive limit, construction uses:

```js
new Array(limit);
```

This creates an array with the configured logical length.

The JavaScript engine’s physical memory representation for sparse arrays is external runtime behavior.

## **15.3 Disabled positive-capacity recorder**

This configuration:

```js
new FlightRecorder({
  enabled: false,
  limit: 2_048,
});
```

does not retain events, but it still creates:

```js
new Array(2_048);
```

To create an empty backing array, the effective limit must be zero.

---

# **16. Facade Recording Cost**

`RedisObservability.record()` performs this work before the recorder decides whether it is enabled:

```js
this.flight.record(
  type,
  {
    context: this.current(),
    ...payload,
  },
);
```

Consequently, every facade record call:

* Calls `AsyncLocalStorage.getStore()`.
* Allocates a new payload-wrapper object.
* Shallow-copies enumerable payload fields.
* Then calls `FlightRecorder.record()`.

## **16.1 Disabled flight recording is not zero work**

When `flight.enabled === false`, `FlightRecorder.record()` returns immediately.

The facade has already created the context-enriched payload wrapper.

Disabling the recorder avoids:

* Event allocation.
* Event freezing.
* Ring assignment.
* Sequence advancement.

It does not avoid the facade’s context lookup and payload spread.

## **16.2 Direct recorder use**

Calling `FlightRecorder.record()` directly avoids the facade’s context wrapper.

It also omits automatic context attachment.

---

# **17. Flight-Record Retrieval Cost**

`recent()` walks backward through the ring.

## **17.1 Without a predicate**

For a normal positive limit `M`, it inspects retained entries until it returns up to:

```txt
min(size, M)
```

references.

## **17.2 With a predicate**

A selective predicate can require scanning the complete retained history to find the requested number of matches.

```js
const errors =
  flight.recent(
    20,
    (event) =>
      event.type.endsWith(':error'),
  );
```

If few records match, the method can inspect every retained slot.

## **17.3 Result allocation**

`recent()` allocates one new result array.

It does not clone event objects or their data.

## **17.4 Default snapshot limit**

`FlightRecorder.snapshot()` defaults to:

```js
Math.min(size, 100)
```

With no predicate, its normal event traversal is bounded to at most 100 returned events.

The metadata still reports the complete retained `size`.

## **17.5 Explicit zero edge**

Because `recent()` uses:

```js
Number(limit) || this.size
```

these calls request the full retained size when nonempty:

```js
flight.recent(0);
flight.snapshot(0);
```

Do not use zero as a low-cost empty-result limit.

A negative value produces an empty result under the current implementation.

---

# **18. Flight-Record Memory Retention**

The ring limit bounds event-reference count, not retained bytes.

## **18.1 Event wrapper**

Each retained event contains:

```txt
sequence
type
at
data
```

The wrapper is shallow-frozen.

## **18.2 `data` is retained by reference**

The recorder does not clone `data`.

```js
flight.record(
  'operation',
  {
    request: largeRequestObject,
  },
);
```

can keep `largeRequestObject` reachable through the event.

## **18.3 Context can retain application graphs**

When recording through `RedisObservability`, the current async context is attached by reference.

A context containing:

```txt
request objects
response objects
large caches
Buffers
application service instances
```

can extend the lifetime of those objects while the event is retained.

## **18.4 Returned arrays extend lifetime**

Even after ring overwrite or `clear()`, an application-held:

```txt
record() result
recent() array
snapshot().recent array
```

can keep an event and its data reachable.

---

# **19. Flight Capacity Planning**

A useful source-independent planning approximation is:

```txt
approximate retained seconds =
  configured event limit
  ÷
  average recorded events per second
```

For example:

```txt
limit:                  512 events
average record rate:   100 events/second
approximate history:   5.12 seconds
```

This is an estimate, not a guarantee.

Bursts, error paths, pipelines, client shutdown, and multiple records per command change the actual retained time window.

## **19.1 Current single-command event rate**

A normally accepted ordinary command currently records at least:

```txt
command:start
command:committed
```

before its successful reply.

A success does not currently append a dedicated `command:success` record.

Errors, timeouts, aborts, late replies, and denials can append additional record types.

## **19.2 Current profile capacities**

| Current client profile | `historyLimit` |
| ---------------------- | -------------: |
| `compat`               |          `512` |
| `enterprise`           |        `2,048` |

The higher enterprise-profile limit retains more event references and potentially more attached context/data.

---

# **20. `FlightRecorder.clear()` and Memory**

`clear()` replaces the backing array:

```js
this.items =
  this.limit
    ? new Array(this.limit)
    : [];
```

It then resets:

```txt
cursor = 0
size   = 0
```

## **20.1 New array allocation**

A positive-capacity clear creates another logical-capacity array.

The previous array becomes reclaimable only when no other references remain.

## **20.2 Sequence is preserved**

`clear()` does not reset `sequence`.

There is no sequence-restart allocation or recorder reconstruction.

## **20.3 No secure erase**

Clear removes current ring references.

It does not overwrite or invalidate:

* External event references.
* Nested data.
* Context objects.
* Strings or Buffers retained elsewhere.

---

# **21. Async Context Performance**

The subsystem exposes two context models with different costs.

## **21.1 `RedisObservability.run()`**

The facade calls:

```js
AsyncLocalStorage.run(
  context || {},
  fn,
);
```

For a truthy context object, the facade:

* Does not clone it.
* Does not merge it.
* Does not freeze it.

The source adds no object-copy step.

The runtime cost of `AsyncLocalStorage.run()` and propagation across asynchronous resources is external Node.js behavior.

## **21.2 `current()`**

`current()` performs:

```js
getStore() || null
```

It returns the store reference rather than allocating a context snapshot.

## **21.3 `RedisContext.run()` and `enter()`**

Both create:

```js
Object.freeze({
  ...parent,
  ...context,
});
```

For top-level parent-key count `P` and child-key count `K`, the source copies up to:

```txt
P + K property assignments
```

before freezing the merged object.

Nested values are not traversed.

## **21.4 Nested context depth**

Each nested `RedisContext.run()` copies the complete active parent’s top-level properties into another object.

Deeply nested scopes with large top-level contexts repeat that copy work.

## **21.5 `bind()`**

Calling `bind()` allocates one closure.

Every invocation then performs the full `run()` merge and freeze path.

## **21.6 Context payload sizing**

Compact context objects reduce:

* Top-level merge work in `RedisContext`.
* Flight-record payload reachability.
* Diagnostic snapshot exposure.
* Closure retention when callbacks are bound.

The source imposes no context-size limit.

---

# **22. Prometheus Formatting Cost**

`formatPrometheus()` performs a complete synchronous formatting pass.

## **22.1 Line allocation**

The function creates a `lines` array and appends strings for every entry.

Each counter or gauge emits:

```txt
1 TYPE line
1 sample line
```

Each histogram with `B` finite boundaries emits:

```txt
1 TYPE line
B finite bucket lines
1 +Inf bucket line
1 sum line
1 count line
```

The total line count is:

```txt
2C
+ 2G
+ Σ(Bh + 4)
```

## **22.2 Label formatting**

For every formatted sample containing labels, `labelsText()`:

1. Creates a shallow merged object.
2. Calls `Object.entries()`.
3. Converts and escapes each value.
4. Creates per-label strings.
5. Joins them into one label block.

Histogram labels are formatted repeatedly for:

* Every finite bucket.
* The `+Inf` bucket.
* `_sum`.
* `_count`.

## **22.3 Histogram expansion**

A histogram stored as one registry entry expands into many output lines.

Increasing bucket count increases:

* Per-observation search work.
* Snapshot array-copy work.
* Formatting iterations.
* Escaped-label work.
* Final output size.

## **22.4 Repeated `# TYPE` declarations**

Formatting is entry-driven.

Multiple label series under the same metric name each emit another `# TYPE` line.

The formatter does not group entries by family before generating metadata.

## **22.5 Full-string construction**

The function finishes with:

```js
`${lines.join('\n')}\n`
```

It does not:

* Stream samples.
* Yield between series.
* Page output.
* Enforce a byte limit.
* Cache an earlier result.

---

# **23. Facade Prometheus Allocation**

`RedisObservability.prometheus()` always performs:

```txt
complete RedisMetrics snapshot
          │
          ▼
complete Prometheus formatting pass
```

At peak during the call, the process can hold:

```txt
live metric registry
+
complete cloned metric snapshot
+
temporary label objects and line strings
+
complete final output string
```

The method does not format directly from the live Maps.

The current `RawNodeRedis.prometheus()` delegates to this same path.

## **23.1 Call-frequency guidance**

Prometheus generation is report work, not a per-command mutation primitive.

Calling it on every command or application request rebuilds the complete output each time.

The source provides no internal cache or refresh interval.

Any application-owned cache is external integration and must define its own freshness and invalidation policy.

---

# **24. Combined Observability Snapshots**

`RedisObservability.snapshot()` performs:

```js
{
  metrics: this.metrics.snapshot(),
  flight: this.flight.snapshot(),
  context: this.current(),
}
```

## **24.1 Metric portion**

The complete current metric registry is cloned.

## **24.2 Flight portion**

The default flight snapshot returns at most 100 event references, while retaining full recorder metadata.

## **24.3 Context portion**

The current context is passed through by reference.

No context clone is allocated.

## **24.4 No atomicity**

The three values are obtained sequentially.

The source provides no lock or transaction around:

```txt
metric state
flight history
active context
```

---

# **25. `RedisHealth` Cost Model**

The health methods are pull-based, but they do not all have the same cost.

| Method         | Principal source-visible work                               |
| -------------- | ----------------------------------------------------------- |
| `liveness()`   | Read `_destroyed`, allocate one report                      |
| `dependency()` | Call `isReady()`, `endpoint()`, and `capabilities()`        |
| `pressure()`   | Call connection snapshot, read queue state, scan tombstones |
| `readiness()`  | Call connection health, call `pressure()`, call `isReady()` |
| `snapshot()`   | Call all four methods and calculate pressure twice          |

## **25.1 `pressure()` calls the complete connection snapshot**

The current `RedisConnection.snapshot()` constructs a broader report containing:

* Endpoint data.
* Parser snapshot.
* Capabilities.
* Connection metrics.
* Batch state.
* Offline-queue state.
* Bootstrap state.

`RedisHealth.pressure()` reads only:

```txt
offlineQueueLength
offlineQueueBytes
needDrain
```

but the complete connection snapshot is created first.

## **25.2 Tombstone scan**

`WireReplyQueue.tombstoneStats()` starts at the pending queue head and follows every node.

For pending queue length `N`, one call examines up to `N` tickets.

The scan occurs even when no ticket is a tombstone.

## **25.3 Aggregate health repeats pressure**

`RedisHealth.snapshot()` calls:

```txt
readiness()
  └─ pressure()

pressure()
```

separately.

Under the current client integration, one health snapshot can therefore:

* Construct two connection snapshots.
* Scan the pending queue for tombstones twice.
* Allocate two pressure-report objects.

## **25.4 Targeted health methods**

When only one answer is needed, the specific method performs less work than the aggregate snapshot.

```js
const live =
  health.liveness();

const pressure =
  health.pressure();
```

Calling `liveness()` does not scan the pending queue.

Calling `pressure()` once performs one pressure calculation.

---

# **26. Current Client Tombstone-Scan Frequency**

The current standalone client calls its tombstone-pressure check after:

* Every routed Redis reply.
* Every single-command timeout.
* Every single-command abort.
* A scheduled tombstone-age recheck.

The check begins by calling:

```js
pendingQueue.tombstoneStats();
```

It therefore scans the remaining pending queue even when the result contains zero tombstones.

## **26.1 Reply path**

A reply is shifted first.

The scan then examines the remaining pending tickets.

A high concurrent pending count can make this source path materially more expensive than the queue’s normal push/shift operations.

## **26.2 Queue push and shift**

The underlying `FastQueue` uses a linked list.

Its current `push()` and `shift()` implementations update head/tail pointers without walking the queue.

The source documents these operations as `O(1)`.

## **26.3 Full rejection**

Rejecting all pending tickets uses `clearWith()` and walks every retained ticket.

That is an exceptional disconnect, close, or pressure path rather than the normal one-reply path.

---

# **27. Pending Queue Memory and Node Pooling**

The current client constructs its reply queue with:

```js
{
  nodePool: true,
  maxPoolSize: 4_096,
  metrics:
    options.observability?.enabled === true,
}
```

## **27.1 Node-pool capacity is not queue capacity**

`maxPoolSize: 4_096` limits retained reusable linked-list nodes after tickets are removed.

It does not limit the number of currently pending tickets.

## **27.2 Pending queue is not bounded by `WireReplyQueue`**

The client does not supply a `maxLength` to `FastQueue`.

The current pending reply queue is therefore unbounded at the queue implementation layer.

## **27.3 Released nodes do not retain tickets**

Before pooling a released node, `FastQueue` sets:

```js
node.value = undefined;
```

The reusable node pool can retain node objects but does not intentionally retain completed ticket values.

## **27.4 Health threshold is not a memory bound**

`health.maxPendingCommands` is used for ratio and status calculations.

It does not stop tickets from entering `pendingQueue`.

---

# **28. Current Client Instrumentation Overhead**

The current standalone client invokes observability methods directly from command paths.

## **28.1 Successful ordinary command**

A typical successful command can cause these observability operations:

At command creation:

```txt
command:start flight record
```

At transport commit:

```txt
pending_commands gauge set
command:committed flight record
```

At reply routing:

```txt
pending_commands gauge set
commands_total counter increment
command_duration_seconds histogram observation
```

The exact sequence depends on connection and command state.

## **28.2 Error and timeout paths**

Additional calls can include:

```txt
command_errors_total
late_replies_total
timeouts_total
aborts_total
denied_commands_total
tombstone gauges
tombstone_pressure_total

command:error
command:late-reply
command:timeout
command:abort
command:denied
tombstone:pressure
```

## **28.3 Instrumentation is synchronous**

Metric normalization and flight recording occur before the client path continues.

No worker or exporter queue removes these operations from the event-loop thread.

## **28.4 Metrics disabled**

When the registry is disabled:

* `inc()` and `add()` return early.
* `observe()` returns immediately.
* `set()` still resolves its overload and returns numeric coercion.
* The current client still makes the method calls.

## **28.5 Flight disabled**

The facade still performs the context lookup and payload spread described earlier.

The recorder then returns without appending the event.

Disabling components reduces work but does not remove every integration call site.

---

# **29. Current Client Option Interactions**

The current client uses observability options in ways that are important for performance tuning.

## **29.1 Profile defaults**

| Option                           |        `compat` |    `enterprise` |
| -------------------------------- | --------------: | --------------: |
| `observability.enabled`          |         `false` |          `true` |
| `observability.metrics`          |          `true` |          `true` |
| `observability.historyLimit`     |           `512` |         `2,048` |
| `observability.slowCommandMs`    |           `100` |            `50` |
| `observability.prometheusPrefix` | `rawnode_redis` | `rawnode_redis` |

## **29.2 `observability.metrics` controls both default components**

The client constructs the facade with:

```js
enabled:
  options.observability?.metrics !== false
```

That `enabled` value is passed to both default-created:

```txt
RedisMetrics
FlightRecorder
```

Therefore:

```js
{
  observability: {
    metrics: false,
  },
}
```

disables metric retention and default flight recording.

## **29.3 `observability.enabled` is not the metric-registry switch**

The current client uses `observability.enabled` for:

* Optional external event dispatch.
* Pending-queue internal metrics.

With compatibility defaults:

```txt
observability.enabled = false
observability.metrics = true
```

the enterprise metric registry and flight recorder are still enabled.

## **29.4 Disabling flight retention while keeping metrics**

A zero effective flight limit disables its recorder independently:

```js
const redis =
  new RawNodeRedis({
    autoConnect: false,
    lazyConnect: true,

    observability: {
      metrics: true,
      historyLimit: 0,
    },
  });
```

The metric registry remains enabled.

The recorder has an empty backing array and retains no events.

## **29.5 Disabling both retained components and flight capacity**

To disable both default metric and flight retention while avoiding a positive-capacity ring array:

```js
const redis =
  new RawNodeRedis({
    autoConnect: false,
    lazyConnect: true,

    observability: {
      metrics: false,
      historyLimit: 0,
    },
  });
```

The client still owns its separate native `_metrics` object.

## **29.6 `slowCommandMs`**

The current standalone client source does not read `observability.slowCommandMs`.

No source-proven instrumentation or performance effect is attached to this option in the current standalone path.

## **29.7 Prefix length**

`prometheusPrefix` affects normalized metric names and output size.

It does not change:

* Series admission logic.
* Histogram bucket count.
* Flight-recorder capacity.
* Health-scan frequency.

---

# **30. Standalone Tuning Knobs**

| Component        | Knob                          | Source-visible performance or memory effect                                  |
| ---------------- | ----------------------------- | ---------------------------------------------------------------------------- |
| `RedisMetrics`   | `enabled`                     | Disables registry mutation through public methods                            |
| `RedisMetrics`   | `maxSeries`                   | Limits newly admitted entries when effective and finite                      |
| `RedisMetrics`   | `prefix` / `prometheusPrefix` | Affects stored key/name string lengths                                       |
| `observe()`      | `buckets`                     | Controls retained arrays, search length, snapshot size, and exposition lines |
| `FlightRecorder` | `enabled`                     | Disables event append, but positive-capacity array still exists              |
| `FlightRecorder` | `limit`                       | Controls retained event count and ring-array logical length                  |
| `FlightRecorder` | `historyLimit`                | Fallback alias for `limit`                                                   |
| `recent()`       | `limit`                       | Controls returned references and normal scan length                          |
| `snapshot()`     | `limit`                       | Controls returned event references; default is at most 100                   |
| Application      | Snapshot frequency            | Controls full-registry clone frequency                                       |
| Application      | Prometheus frequency          | Controls complete snapshot and text-generation frequency                     |
| Application      | Context size                  | Affects merge work and retained record graphs                                |
| Application      | Flight payload size           | Affects retained memory per event                                            |
| Application      | Health-report choice          | Controls whether pending tombstones are scanned                              |

---

# **31. Tuning by Workload Shape**

There is no one source-defined production preset.

Capacity should be based on the workload’s actual identity and record rates.

## **31.1 Low-cardinality metrics**

For metrics using a small fixed value set:

```js
metrics.inc(
  'commands_total',
  1,
  {
    command: 'GET',
    outcome: 'resolved',
  },
);
```

series growth is controlled by the number of command/outcome combinations.

## **31.2 High-cardinality application data**

Values that grow with traffic should generally not be used as labels unless the resulting series growth is intentional and budgeted.

The registry will retain every admitted identity until reset.

## **31.3 Histogram-heavy workloads**

When many histogram identities exist, bucket count multiplies:

* Retained numeric-array positions.
* Observation search work.
* Snapshot copy work.
* Prometheus lines.

Use only boundaries required by the application’s actual reporting questions.

The module defines no automatic bucket compression.

## **31.4 High event-rate workloads**

A larger flight limit increases retained diagnostic coverage but also:

* Increases logical ring capacity.
* Retains more event wrappers.
* Retains more context and data references.
* Increases worst-case filtered `recent()` scanning.

## **31.5 Large pending queues**

Current health and tombstone-pressure checks can scan the complete pending queue.

Health-scrape frequency and timeout behavior should be measured under realistic pending-command counts.

---

# **32. Source-Valid Capacity Inspection**

A metrics snapshot can be used to inspect current admitted identities:

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';

const configuredMaxSeries = 256;

const metrics =
  new RedisMetrics({
    maxSeries:
      configuredMaxSeries,
  });

metrics.inc(
  'operations_total',
  1,
  {
    operation: 'lookup',
  },
);

metrics.observe(
  'operation_duration_seconds',
  0.025,
  {
    operation: 'lookup',
  },
);

const snapshot =
  metrics.snapshot();

const admittedSeries =
  snapshot.counters.length +
  snapshot.gauges.length +
  snapshot.histograms.length;

console.log({
  configuredMaxSeries,
  admittedSeries,
  droppedAttempts:
    snapshot.droppedSeries,
});

metrics.reset();
```

Return shape:

```js
{
  configuredMaxSeries: 256,
  admittedSeries: 2,
  droppedAttempts: 0,
}
```

The configured maximum is retained by application code because the snapshot does not include it.

---

# **33. Source-Valid Flight Sizing**

```js
import {
  FlightRecorder,
} from 'rawnode-redis/observability';

const flight =
  new FlightRecorder({
    limit: 128,
  });

flight.record(
  'operation:start',
  {
    operation: 'lookup',
  },
);

const report =
  flight.snapshot(20);

console.log({
  retained:
    report.size,

  returned:
    report.recent.length,

  capacity:
    report.limit,
});

flight.clear();
```

The snapshot contains newly allocated metadata and a new event-reference array.

The event and its nested `data` are not cloned.

---

# **34. Targeted Health Collection**

When only one probe is required, call that probe directly.

```js
import {
  RedisHealth,
} from 'rawnode-redis/observability';

const health =
  new RedisHealth(client);

// Does not perform a tombstone scan.
const liveness =
  health.liveness();

// Performs one pressure calculation.
const pressure =
  health.pressure();

// Performs aggregate collection and calculates pressure twice.
const aggregate =
  health.snapshot();

console.log({
  liveness,
  pressure,
  aggregate,
});
```

This does not change the client or queue state.

It only changes the amount of report work performed.

---

# **35. Measurement Strategy**

Source analysis establishes where work occurs, but it does not establish deployment cost.

Measure at least:

| Measurement                                            | Why it matters                                      |
| ------------------------------------------------------ | --------------------------------------------------- |
| Command throughput with observability enabled/disabled | Quantifies instrumentation cost                     |
| Command latency percentiles                            | Detects per-operation overhead                      |
| Event-loop delay                                       | Captures synchronous snapshot and formatting impact |
| Heap used after steady-state cardinality               | Measures retained registry and flight state         |
| Allocation rate                                        | Captures label, key, snapshot, and formatter churn  |
| Garbage-collection pause time                          | Captures temporary report allocation effects        |
| `droppedSeries` rate                                   | Detects cardinality-budget exhaustion               |
| Admitted series count                                  | Tracks live registry size                           |
| Histogram series and bucket totals                     | Explains snapshot/output growth                     |
| Flight record rate                                     | Estimates retained diagnostic time window           |
| Average retained payload size                          | Explains ring-memory usage                          |
| Prometheus response size                               | Measures text-output cost                           |
| Prometheus generation duration                         | Measures synchronous scrape work                    |
| Pending queue length                                   | Explains tombstone-scan work                        |
| Tombstone count and age                                | Explains pressure and late-reply retention          |
| Health generation duration                             | Detects repeated queue-scan cost                    |

> No benchmark result is established by this subsystem. Measure instrumentation overhead, series cardinality, snapshot cost, formatter allocations, retained flight-record data, and AsyncLocalStorage impact in the deployment environment.

---

# **36. Benchmark Isolation**

A useful measurement sequence is:

```txt
1. Application/client path without custom observability calls
2. Metrics enabled, flight limit zero
3. Flight enabled, metrics disabled through explicit component injection if required
4. Metrics and flight enabled
5. Snapshot collection at intended cadence
6. Prometheus formatting at intended scrape cadence
7. Health probes at intended probe cadence
8. Failure load with timeouts and tombstones
```

The current client’s native metrics remain separate from the enterprise `RedisMetrics` registry.

`observability.metrics: false` does not remove the client’s native `_metrics` updates.

---

# **37. Operational Tuning Workflow**

## **37.1 Define metric families first**

List every metric name, type, and label dimension.

Calculate possible normalized combinations.

Count the same name separately when it is used under another metric type.

## **37.2 Validate the series limit outside the class**

The constructor does not reject `NaN`, `Infinity`, or fractional values.

Application configuration should establish whether a finite integer is required before constructing the registry.

## **37.3 Keep labels bounded**

Prefer small controlled value sets for labels intended for aggregation.

Do not depend on `maxSeries` as the only protection against dynamic identifiers.

## **37.4 Minimize histogram layouts**

Every additional boundary affects mutation, retention, snapshots, and exposition.

## **37.5 Size diagnostic history by event rate**

Choose a flight limit from:

```txt
desired approximate history duration
×
expected record rate
```

Then measure actual event rates because different client paths create different record counts.

## **37.6 Keep context and event payloads compact**

Context and `data` are retained by reference.

A small wrapper containing stable correlation identifiers has a different memory profile from a full request or application object.

## **37.7 Separate mutation cadence from report cadence**

Metrics may be updated on every operation.

Full snapshots and Prometheus text do not need to be generated on every operation unless the application explicitly requires that behavior.

## **37.8 Use targeted health calls where appropriate**

A liveness-only endpoint does not require the aggregate health snapshot’s repeated pressure scans.

## **37.9 Monitor both count and output size**

A finite series count does not bound:

* Label length.
* Histogram array length.
* Snapshot bytes.
* Prometheus response bytes.
* Flight payload bytes.

---

# **38. Not Applicable — Subsystem-Owned Backpressure**

This category does not apply directly to the six observability modules.

They own no:

```txt
export queue
network socket
stream
worker job queue
remote-write buffer
HTTP response stream
```

They therefore expose no observability-specific:

```txt
drain
high-water mark
overflow strategy
retry
batch size
```

configuration.

`RedisHealth` can report:

```js
backpressure:
  connection.needDrain === true
```

but that value comes from the adjacent Redis connection.

It does not control observability work or alter the pressure status directly.

---

# **39. Not Applicable — Worker Offload**

The observability subsystem does not use `node:worker_threads`.

Metric mutation, diagnostic recording, snapshots, Prometheus formatting, context merging, and health calculation occur in the calling thread.

The current broader client has worker-based JSON functionality, but that worker lifecycle does not offload these observability operations.

---

# **40. Common Performance Misunderstandings**

| Assumption                                                    | Current behavior                                                             |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `maxSeries` makes every update constant-allocation            | Existing-series calls still normalize labels and build keys                  |
| Admission scans every metric entry                            | It reads three Map sizes; no source-level entry scan occurs                  |
| `maxSeries: 0` disables metrics                               | It resolves to `4096`                                                        |
| Any `maxSeries` value creates a finite cap                    | `NaN` and `Infinity` do not                                                  |
| A zero metric value consumes no memory                        | A new zero-valued series still occupies an entry                             |
| Histograms store one number                                   | They retain boundaries, per-bucket counts, sum, and count                    |
| Changing custom buckets updates an existing histogram         | The first bucket layout remains                                              |
| Flight memory is fixed by `limit` in bytes                    | Only retained event count is bounded                                         |
| Disabling a recorder avoids all facade record work            | Context lookup and payload spread still occur                                |
| `FlightRecorder.snapshot()` clones event payloads             | It returns references to retained event objects                              |
| `recent(0)` is a low-cost empty query                         | It requests the full retained size when nonempty                             |
| Prometheus formatting reads Maps directly                     | The facade first clones a full metric snapshot                               |
| Prometheus text is streamed                                   | One complete string is built synchronously                                   |
| One `# TYPE` line is emitted per family                       | One is emitted per snapshot entry                                            |
| `RedisHealth.snapshot()` calculates pressure once             | It calculates pressure twice                                                 |
| Pending-queue health is a constant-time read                  | Tombstone statistics scan the complete queue                                 |
| Queue node-pool size limits pending commands                  | It limits reusable nodes, not live queue length                              |
| `health.maxPendingCommands` prevents queue growth             | It is a reporting threshold                                                  |
| `observability.enabled: false` disables enterprise metrics    | The current client uses `observability.metrics` for component enablement     |
| `observability.metrics: false` removes all observability work | Calls remain, and positive flight capacity may still allocate unless reduced |
| `slowCommandMs` controls current standalone instrumentation   | No current standalone use is established                                     |

---

# **41. Confirmed Performance and Memory Limitations**

| Limitation                                      | Consequence                                                                            |
| ----------------------------------------------- | -------------------------------------------------------------------------------------- |
| Synchronous mutation                            | Instrumentation work runs in the caller’s current stack                                |
| Per-call label normalization                    | Existing series still incur key enumeration, sorting, conversion, and key construction |
| No normalized-label cache                       | Reused caller label objects are normalized again                                       |
| Shared series budget                            | One family can consume capacity needed by another                                      |
| No series eviction                              | Admitted identities remain until full reset                                            |
| No per-series deletion                          | Inactive entries cannot be released individually                                       |
| Invalid effective `maxSeries`                   | A nonnumeric truthy value or infinity can remove the finite cap                        |
| Count-only cardinality bound                    | Name, label, key, and bucket sizes remain unbounded                                    |
| Histogram linear bucket search                  | Observation work grows with boundary count                                             |
| Per-histogram arrays                            | Every histogram series retains its own boundaries and counts                           |
| Full snapshot cloning                           | Every series and histogram array is copied                                             |
| No snapshot paging                              | Large registries are cloned in one synchronous operation                               |
| Fixed record count only                         | Flight payload bytes remain unbounded                                                  |
| Data retained by reference                      | Event payloads and contexts can hold large graphs                                      |
| Positive disabled ring allocation               | `enabled: false` does not force an empty backing array                                 |
| No report cache                                 | Every snapshot and Prometheus call rebuilds its output                                 |
| Full Prometheus string                          | Text is not streamed or size-limited                                                   |
| Entry-driven metadata                           | Repeated `# TYPE` lines increase output                                                |
| Async context runtime cost is external          | No source-level performance guarantee exists                                           |
| Merged context allocation                       | `RedisContext.run()` and `enter()` copy top-level properties                           |
| Bound callbacks retain references               | Context graphs can outlive original scopes                                             |
| Health pressure scans pending tickets           | Cost grows with pending queue length                                                   |
| Aggregate health repeats pressure               | Queue and connection work can be duplicated                                            |
| Current pending queue is unbounded              | Health thresholds do not cap retained tickets                                          |
| Automatic client instrumentation is synchronous | Current command paths execute metric and record calls directly                         |
| Disabling components is not zero overhead       | Integration call sites and some wrapper work remain                                    |
| No benchmark guarantee                          | Deployment measurement remains required                                                |

---

# **42. Performance Summary**

The subsystem’s source-backed performance model is:

```txt
operation instrumentation
        │
        ├─► normalize name and labels
        ├─► construct one series key
        ├─► update one Map entry
        └─► optionally append one ring event
        │
        ▼
bounded entry count only when configured correctly
        │
        ├─► no metric eviction
        ├─► no per-series expiry
        └─► no flight byte limit
        │
        ▼
pull-based reporting
        │
        ├─► clone complete metrics
        ├─► collect recent event references
        ├─► scan local health inputs
        └─► build complete Prometheus text
```

The primary tuning rules are:

1. Use a validated finite `maxSeries` when a hard entry-count policy is required.
2. Budget series from normalized label combinations across all three metric types.
3. Keep label values bounded and compact.
4. Keep histogram boundary counts aligned with actual reporting needs.
5. Size flight history from measured record rate and desired retention time.
6. Keep flight payloads and async contexts small because they are retained by reference.
7. Generate full snapshots and Prometheus text at an intentional reporting cadence.
8. Prefer targeted health methods when a complete aggregate report is unnecessary.
9. Treat pending-command health thresholds as reporting thresholds, not queue-memory limits.
10. Measure instrumentation, allocation, heap retention, event-loop delay, scrape cost, and tombstone-scan behavior under deployment load.

Reply: “Begin Chapter 14” to continue.
