# **RawNode Redis — Observability Documentation**

## **CHAPTER 9 — Prometheus Text Formatting: Counters, Gauges, Histograms, Labels, and Limitations**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: `src/redis/observability/RedisMetrics.js`, `src/redis/client.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Introduction**

`formatPrometheus()` is RawNode Redis Observability’s synchronous text formatter for metric snapshots.

It converts the counter, gauge, and histogram arrays produced by `RedisMetrics.snapshot()` into one string containing:

* `# TYPE` declarations.
* Counter samples.
* Gauge samples.
* Cumulative histogram bucket samples.
* Histogram `+Inf` buckets.
* Histogram `_sum` samples.
* Histogram `_count` samples.
* Escaped label values.
* One final newline.

Its public signature is:

```js
formatPrometheus(snapshot)
```

The formatter is also used by:

```js
RedisObservability.prototype.prometheus()
```

which formats a freshly generated `RedisMetrics` snapshot on every call.

The current high-level `RawNodeRedis` client delegates its public:

```js
client.prometheus()
```

method to the same facade operation.

> **Core operating model**
>
> `formatPrometheus()` receives an already assembled metric snapshot, synchronously builds all exposition lines in memory, joins them into one string, and returns that string. It does not collect measurements, open an HTTP endpoint, or send data to Prometheus.

---

# **2. What Problem Does Prometheus Text Formatting Solve?**

`RedisMetrics` stores measurement state as JavaScript objects and arrays.

Monitoring integrations generally need a textual representation that can be returned by an application-owned endpoint or transported by another application-owned integration.

## **2.1 Challenge 1 — Registry snapshots are not exposition text**

A counter snapshot entry has this shape:

```js
{
  name: 'rawnode_redis_commands_total',
  labels: {
    command: 'GET',
  },
  value: 12,
}
```

That object is useful to JavaScript code, but it is not itself a Prometheus text sample.

The formatter converts it into:

```txt
# TYPE rawnode_redis_commands_total counter
rawnode_redis_commands_total{command="GET"} 12
```

## **2.2 Challenge 2 — Histograms store non-cumulative bucket counts**

`RedisMetrics.observe()` stores one count for each individual bucket and one additional overflow count.

For example:

```js
{
  buckets: [0.1, 0.5, 1],
  counts: [2, 3, 1, 4],
}
```

means:

```txt
2 observations assigned to the 0.1 bucket
3 observations assigned to the 0.5 bucket
1 observation assigned to the 1 bucket
4 observations assigned to overflow
```

The formatter converts those individual counts into cumulative output:

```txt
le="0.1"  2
le="0.5"  5
le="1"    6
le="+Inf" 10
```

## **2.3 Challenge 3 — Label values require textual escaping**

Label values can contain:

* Backslashes.
* Line-feed characters.
* Double quotes.

The formatter escapes those three characters before inserting values into quoted label text.

## **2.4 Challenge 4 — Applications need one complete response body**

The formatter returns one string rather than requiring callers to manually construct and concatenate metric lines.

---

# **`formatPrometheus()` addresses these concerns through one deterministic formatting pass.**

## **✓ Counter and gauge formatting**

Each entry produces one `# TYPE` line and one sample line.

## **✓ Histogram expansion**

Each histogram produces cumulative bucket lines, an explicit `+Inf` bucket, `_sum`, and `_count`.

## **✓ Label merging**

Histogram bucket labels are built by merging base labels with a generated `le` label.

## **✓ Label-value escaping**

Backslashes, line feeds, and double quotes are escaped.

## **✓ Pull-based output**

Text is generated only when `formatPrometheus()` or a delegating `prometheus()` method is called.

---

# **3. Responsibility Boundary**

| Capability                                | Status                                 |
| ----------------------------------------- | -------------------------------------- |
| Counter text formatting                   | ✅ **Confirmed by current source**      |
| Gauge text formatting                     | ✅ **Confirmed by current source**      |
| Histogram bucket expansion                | ✅ **Confirmed by current source**      |
| Cumulative histogram conversion           | ✅ **Confirmed by current source**      |
| `+Inf`, `_sum`, and `_count` output       | ✅ **Confirmed by current source**      |
| Label-value escaping for `\`, LF, and `"` | ✅ **Confirmed by current source**      |
| Base/extra label merging                  | ✅ **Confirmed by current source**      |
| Final trailing newline                    | ✅ **Confirmed by current source**      |
| HTTP server or `/metrics` route           | ❌ **Not implemented**                  |
| Prometheus remote write                   | ❌ **Not implemented**                  |
| Pushgateway integration                   | ❌ **Not implemented**                  |
| Metric collection or polling              | ❌ **Not implemented**                  |
| Counter/gauge/histogram storage           | ❌ **Delegated to `RedisMetrics`**      |
| Metric-name sanitization                  | ❌ **Not implemented by the formatter** |
| Label-key sanitization                    | ❌ **Not implemented by the formatter** |
| Metric-type conflict detection            | ❌ **Not implemented**                  |
| Snapshot schema validation                | ❌ **Not implemented**                  |
| `# HELP` lines                            | ❌ **Not implemented**                  |
| `# UNIT` lines                            | ❌ **Not implemented**                  |
| Timestamps                                | ❌ **Not implemented**                  |
| Exemplars                                 | ❌ **Not implemented**                  |
| Summaries                                 | ❌ **Not implemented**                  |
| Native histograms                         | ❌ **Not implemented**                  |
| OpenMetrics EOF marker                    | ❌ **Not implemented**                  |
| Streaming output                          | ❌ **Not implemented**                  |
| Compression                               | ❌ **Not implemented**                  |
| Authentication or authorization           | ❌ **Not implemented**                  |
| Sensitive-data redaction                  | ❌ **Not implemented**                  |

The formatter produces text only. Deployment and transport concerns remain outside this subsystem.

---

# **4. Exports and Stability**

`src/redis/observability/prometheus.js` defines:

```js
export function formatPrometheus(snapshot)
export default formatPrometheus
```

The observability entrypoint re-exports the named function:

```js
export {
  formatPrometheus,
} from './prometheus.js';
```

The active package root re-exports the observability entrypoint, and the package export map declares:

```txt
rawnode-redis/observability
```

## **4.1 Export matrix**

| Export                   | Kind          | Observability entrypoint |  Package root | Stability                |
| ------------------------ | ------------- | -----------------------: | ------------: | ------------------------ |
| Named `formatPrometheus` | Function      |              Re-exported |   Re-exported | Package-public           |
| Component default        | Same function |            Not forwarded | Not forwarded | Component-module default |

## **4.2 Recommended package import**

```js
import {
  formatPrometheus,
} from 'rawnode-redis/observability';
```

The package root also exposes the named function:

```js
import {
  formatPrometheus,
} from 'rawnode-redis';
```

The dedicated observability subpath makes the subsystem boundary clearer.

## **4.3 No default export from the package subpath**

This is not supported:

```js
import formatPrometheus from 'rawnode-redis/observability';
```

The component file has a default export, but `src/redis/observability/index.js` does not forward it as a default package export.

---

# **5. Public API Overview**

## **5.1 Signature**

```js
formatPrometheus(snapshot)
```

## **5.2 API contract**

| Property          | Behavior                |
| ----------------- | ----------------------- |
| API kind          | Package-public function |
| Execution         | Synchronous             |
| Promise behavior  | Returns no Promise      |
| Return type       | String                  |
| Input mutation    | None intentionally      |
| Retained state    | None                    |
| Network I/O       | None                    |
| Redis I/O         | None                    |
| Events            | None                    |
| Cleanup           | None                    |
| Custom validation | None                    |
| Custom errors     | None                    |

## **5.3 Return summary**

| Input                           | Return                                          |
| ------------------------------- | ----------------------------------------------- |
| Falsy snapshot                  | `''`                                            |
| Truthy snapshot with no entries | `'\n'`                                          |
| Snapshot with entries           | Complete formatted text ending in `'\n'`        |
| Malformed truthy snapshot       | May throw a native synchronous JavaScript error |

---

# **6. Accepted Snapshot Model**

The formatter reads only these three top-level properties:

```js
snapshot.counters
snapshot.gauges
snapshot.histograms
```

Each missing or falsy property is treated as an empty array through:

```js
snapshot.counters || []
snapshot.gauges || []
snapshot.histograms || []
```

Other snapshot properties are ignored.

For example, the following `RedisMetrics.snapshot()` metadata is not emitted:

```txt
enabled
prefix
createdAt
uptimeMs
droppedSeries
```

## **6.1 Expected shape**

```js
{
  counters: CounterEntry[],
  gauges: GaugeEntry[],
  histograms: HistogramEntry[],
}
```

## **6.2 Counter entry**

```js
{
  name,
  labels,
  value,
}
```

## **6.3 Gauge entry**

```js
{
  name,
  labels,
  value,
}
```

## **6.4 Histogram entry**

```js
{
  name,
  labels,
  buckets,
  counts,
  sum,
  count,
}
```

## **6.5 Minimal direct snapshot**

```js
const snapshot = {
  counters: [],
  gauges: [],
  histograms: [],
};
```

The formatter does not require the full metadata wrapper returned by `RedisMetrics.snapshot()`.

---

# **7. Core Formatting Pipeline**

```txt
formatPrometheus(snapshot)
          │
          ├─► snapshot is falsy?
          │       └─► return ""
          │
          ├─► create lines[]
          │
          ├─► iterate counters
          │       ├─► append # TYPE ... counter
          │       └─► append one counter sample
          │
          ├─► iterate gauges
          │       ├─► append # TYPE ... gauge
          │       └─► append one gauge sample
          │
          ├─► iterate histograms
          │       ├─► append # TYPE ... histogram
          │       ├─► cumulatively add finite-bucket counts
          │       ├─► append +Inf bucket
          │       ├─► append _sum
          │       └─► append _count
          │
          └─► return lines.join("\n") + "\n"
```

The output order is always:

```txt
all counter entries
all gauge entries
all histogram entries
```

Within each category, array iteration order is preserved.

---

# **8. Counter Formatting**

## **8.1 Input shape**

```js
{
  name: 'rawnode_redis_commands_total',
  labels: {
    command: 'GET',
    outcome: 'resolved',
  },
  value: 12,
}
```

## **8.2 Output**

```txt
# TYPE rawnode_redis_commands_total counter
rawnode_redis_commands_total{command="GET",outcome="resolved"} 12
```

## **8.3 Formatting algorithm**

For each counter entry, the formatter appends:

```js
`# TYPE ${entry.name} counter`
```

followed by:

```js
`${entry.name}${labelsText(entry.labels)} ${Number(entry.value) || 0}`
```

## **8.4 Counter numeric coercion**

Counter values use:

```js
Number(entry.value) || 0
```

| Input value | Emitted numeric text |
| ----------- | -------------------: |
| `12`        |                 `12` |
| `'12'`      |                 `12` |
| `-3`        |                 `-3` |
| `0`         |                  `0` |
| `-0`        |                  `0` |
| `true`      |                  `1` |
| `false`     |                  `0` |
| `null`      |                  `0` |
| `undefined` |                  `0` |
| `''`        |                  `0` |
| `'invalid'` |                  `0` |
| `NaN`       |                  `0` |
| `Infinity`  |           `Infinity` |
| `-Infinity` |          `-Infinity` |

The formatter does not enforce monotonic counter semantics.

A negative counter value is emitted as a negative value.

## **8.5 No-label counter**

```js
{
  name: 'rawnode_redis_operations_total',
  labels: {},
  value: 4,
}
```

produces no empty braces:

```txt
# TYPE rawnode_redis_operations_total counter
rawnode_redis_operations_total 4
```

---

# **9. Gauge Formatting**

## **9.1 Input shape**

```js
{
  name: 'rawnode_redis_pending_commands',
  labels: {
    queue: 'main',
  },
  value: 7,
}
```

## **9.2 Output**

```txt
# TYPE rawnode_redis_pending_commands gauge
rawnode_redis_pending_commands{queue="main"} 7
```

## **9.3 Formatting algorithm**

For each gauge entry, the formatter appends:

```js
`# TYPE ${entry.name} gauge`
```

followed by:

```js
`${entry.name}${labelsText(entry.labels)} ${Number(entry.value) || 0}`
```

## **9.4 Gauge numeric coercion**

Gauge values use the same conversion as counters:

```js
Number(entry.value) || 0
```

Negative, fractional, and non-finite values are not rejected by this function.

## **9.5 Counter and gauge type conflicts**

The current `RedisMetrics` registry permits the same normalized name and label set to exist in both the counter and gauge Maps.

If such a snapshot is formatted, the output contains both declarations:

```txt
# TYPE rawnode_redis_operations counter
rawnode_redis_operations{component="cache"} 1
# TYPE rawnode_redis_operations gauge
rawnode_redis_operations{component="cache"} 7
```

`formatPrometheus()` does not detect, reject, reconcile, or rename the conflict.

> ⚠️ **External Prometheus behavior**
>
> How a Prometheus-compatible collector handles conflicting type declarations is external behavior. Avoid reusing one normalized metric name across different metric types.

---

# **10. Histogram Formatting**

## **10.1 Input shape**

```js
{
  name: 'rawnode_redis_command_duration_seconds',
  labels: {
    command: 'GET',
  },
  buckets: [0.1, 0.5, 1],
  counts: [2, 3, 1, 4],
  sum: 3.25,
  count: 10,
}
```

The expected `counts` model is:

```txt
counts[0]                  observations assigned to bucket 0
counts[1]                  observations assigned to bucket 1
...
counts[buckets.length - 1] observations assigned to the last finite bucket
counts[counts.length - 1]  observations above all finite buckets
```

For a normal `RedisMetrics` histogram:

```txt
counts.length === buckets.length + 1
```

## **10.2 Output**

```txt
# TYPE rawnode_redis_command_duration_seconds histogram
rawnode_redis_command_duration_seconds_bucket{command="GET",le="0.1"} 2
rawnode_redis_command_duration_seconds_bucket{command="GET",le="0.5"} 5
rawnode_redis_command_duration_seconds_bucket{command="GET",le="1"} 6
rawnode_redis_command_duration_seconds_bucket{command="GET",le="+Inf"} 10
rawnode_redis_command_duration_seconds_sum{command="GET"} 3.25
rawnode_redis_command_duration_seconds_count{command="GET"} 10
```

## **10.3 Cumulative conversion**

The formatter starts with:

```js
let cumulative = 0;
```

For each finite boundary, it performs:

```js
cumulative += entry.counts[i] || 0;
```

It then emits the current cumulative total.

Using the example counts:

```txt
first boundary:  0 + 2       = 2
second boundary: 2 + 3       = 5
third boundary:  5 + 1       = 6
+Inf:            6 + 4       = 10
```

## **10.4 `+Inf` bucket**

After all finite boundaries, the formatter adds:

```js
entry.counts[entry.counts.length - 1] || 0
```

and emits:

```txt
le="+Inf"
```

The literal label value is:

```txt
+Inf
```

## **10.5 Sum and count**

The formatter emits:

```js
`${entry.name}_sum${labelsText(entry.labels)} ${entry.sum || 0}`
```

and:

```js
`${entry.name}_count${labelsText(entry.labels)} ${entry.count || 0}`
```

Unlike counter and gauge values, histogram:

```txt
bucket counts
sum
count
```

are not explicitly passed through `Number()` by this function.

For valid `RedisMetrics.snapshot()` input, these values are numbers.

For manually constructed snapshots, ordinary JavaScript addition and string interpolation behavior applies.

## **10.6 Per-bucket counts must not already be cumulative**

The formatter assumes the `counts` array contains individual bucket assignments, matching `RedisMetrics.observe()`.

If a caller supplies already cumulative counts, `formatPrometheus()` cumulatively adds them again.

The function does not detect which count representation was supplied.

## **10.7 Bucket order**

The formatter emits buckets in the order provided by:

```js
entry.buckets
```

It does not sort, deduplicate, or validate boundaries.

`RedisMetrics` sorts finite boundaries when a histogram series is first created, so normal registry snapshots provide ascending buckets.

A manually constructed snapshot is trusted as supplied.

## **10.8 Bucket/count consistency is not validated**

The formatter does not verify:

```txt
counts.length === buckets.length + 1
```

It also does not verify that:

```txt
the emitted +Inf cumulative count === entry.count
```

Malformed snapshots can therefore produce internally inconsistent text.

---

# **11. Histogram Line Model**

For a histogram containing `B` finite boundaries, the formatter emits:

```txt
1 TYPE line
B finite bucket lines
1 +Inf bucket line
1 sum line
1 count line
```

The total is:

```txt
B + 4 lines
```

For example, a histogram with 14 finite boundaries emits:

```txt
18 lines
```

No blank separator is inserted before the next metric entry.

---

# **12. Label Construction**

Labels are formatted by internal, non-exported machinery.

Conceptually:

```js
const merged = {
  ...(labels || {}),
  ...(extra || {}),
};
```

The formatter then applies:

```js
Object.entries(merged)
```

and emits:

```txt
{key="value",key2="value2"}
```

## **12.1 Empty labels**

When the merged object has no entries, the formatter returns:

```txt
""
```

rather than:

```txt
{}
```

## **12.2 Base labels**

Counter and gauge samples use only:

```js
entry.labels
```

Histogram `_sum` and `_count` samples also use only:

```js
entry.labels
```

## **12.3 Extra labels**

Histogram bucket samples add:

```js
{
  le: boundary,
}
```

or:

```js
{
  le: '+Inf',
}
```

## **12.4 Extra-label precedence**

Extra labels are spread after base labels:

```js
{
  ...(labels || {}),
  ...(extra || {}),
}
```

An extra label therefore replaces a matching base-label value.

A histogram whose base labels contain:

```js
{
  le: 'application-value',
  command: 'GET',
}
```

has its `le` value replaced on bucket lines:

```txt
{le="0.1",command="GET"}
```

The base `le` value remains present on `_sum` and `_count` lines because those calls add no extra labels.

> **Reserved-label guidance**
>
> Avoid using `le` as an application-defined base label for a histogram. The formatter uses that key for bucket boundaries.

## **12.5 No label sorting in the formatter**

`formatPrometheus()` does not sort label keys.

Output order follows the property-enumeration order of the merged object.

`RedisMetrics` sorts source label keys before storing a series, so labels from its normal snapshots are already held in normalized sorted order.

Directly constructed snapshots receive no such formatter-level ordering.

## **12.6 No label-key sanitization**

The formatter inserts label keys directly:

```js
`${key}="..."`
```

It does not:

* Sanitize label keys.
* Validate label-key syntax.
* Escape label keys.
* Reject duplicates created by caller-controlled objects.

`RedisMetrics` sanitizes label keys before producing its snapshots.

Direct callers of `formatPrometheus()` remain responsible for key validity.

---

# **13. Label-Value Escaping**

The formatter applies three replacements to every emitted label value.

```js
String(value)
  .replace(/\\/g, '\\\\')
  .replace(/\n/g, '\\n')
  .replace(/"/g, '\\"');
```

## **13.1 Escape matrix**

| Input character  | Output text |
| ---------------- | ----------- |
| Backslash `\`    | `\\`        |
| Line feed        | `\n`        |
| Double quote `"` | `\"`        |

## **13.2 Example**

Input:

```js
{
  detail: 'path\\cache\n"quoted"',
}
```

is emitted as:

```txt
detail="path\\cache\n\"quoted\""
```

## **13.3 String conversion**

Label values are passed through:

```js
String(value)
```

before escaping.

Examples for manually supplied snapshots:

| Input label value | Text before escaping                    |
| ----------------- | --------------------------------------- |
| `7`               | `'7'`                                   |
| `false`           | `'false'`                               |
| `null`            | `'null'`                                |
| `undefined`       | `'undefined'`                           |
| Object            | Result of its string conversion         |
| Symbol            | JavaScript symbol string representation |

`RedisMetrics` normally filters out:

```txt
undefined
null
empty string
```

and stringifies retained values before snapshot creation.

The formatter itself does not perform that filtering.

## **13.4 Escaping limitations**

The formatter does not transform every possible control character.

For example, it contains no explicit replacement for:

```txt
carriage return
tab
other control characters
```

It also performs no redaction.

> **Escaping is not redaction**
>
> Escaping preserves quoted output structure for the three handled characters. It does not remove credentials, identifiers, personal data, or other sensitive content.

---

# **14. Metric-Name Handling**

`formatPrometheus()` emits:

```js
entry.name
```

directly.

It does not:

* Add a prefix.
* Sanitize unsupported characters.
* Validate name syntax.
* Apply a fallback name.
* Detect duplicate names.
* Detect names that collide with generated histogram suffixes.

Name normalization belongs to `RedisMetrics`.

## **14.1 Normal registry path**

```txt
RedisMetrics mutation
       │
       ├─► sanitize name
       ├─► add configured prefix
       └─► retain normalized entry
               │
               ▼
       RedisMetrics.snapshot()
               │
               ▼
       formatPrometheus()
               │
               └─► emit retained name unchanged
```

## **14.2 Direct formatter use**

A direct caller can supply:

```js
{
  name: 'not validated',
}
```

The formatter emits it as supplied.

It does not establish that the resulting text will be accepted by an external collector.

---

# **15. Output Ordering**

The formatter uses three consecutive loops:

```txt
counters
gauges
histograms
```

## **15.1 Category order**

Even when a gauge was inserted before a counter in application time, all counters are emitted before all gauges because the input categories are processed separately.

## **15.2 Entry order**

Within each category, the formatter preserves the supplied array’s iteration order.

`RedisMetrics.snapshot()` constructs its arrays from `Map.values()`, so its entries follow current Map iteration order.

The formatter applies no alphabetical or label-based sort.

## **15.3 Histogram sub-order**

Each histogram emits:

```txt
TYPE
finite buckets in entry.buckets order
+Inf bucket
sum
count
```

## **15.4 No blank lines**

Metric entries are joined by a single line feed.

No empty separator line is added between metric families.

---

# **16. Repeated `# TYPE` Lines**

The formatter is entry-driven rather than unique-family-driven.

Each counter entry produces its own:

```txt
# TYPE <name> counter
```

line.

For two counter series sharing a name but using different labels:

```js
{
  counters: [
    {
      name: 'rawnode_redis_commands_total',
      labels: { command: 'GET' },
      value: 3,
    },
    {
      name: 'rawnode_redis_commands_total',
      labels: { command: 'SET' },
      value: 2,
    },
  ],
}
```

the output is:

```txt
# TYPE rawnode_redis_commands_total counter
rawnode_redis_commands_total{command="GET"} 3
# TYPE rawnode_redis_commands_total counter
rawnode_redis_commands_total{command="SET"} 2
```

The formatter does not consolidate the declarations into one line per unique metric name.

The same behavior applies to gauges and histograms.

> ⚠️ **External Prometheus behavior**
>
> The handling of repeated metadata lines by an external collector is outside this module. The current formatter always emits one declaration per snapshot entry.

---

# **17. Duplicate Samples and Type Conflicts**

No deduplication occurs.

If a snapshot contains the same entry twice, the formatter emits the sample twice.

The formatter also performs no conflict detection for:

* One name appearing as a counter and gauge.
* One name appearing as a counter and histogram.
* Duplicate histogram entries.
* A counter named with an existing histogram’s `_sum` suffix.
* A gauge named with an existing histogram’s `_bucket` suffix.
* Different histogram layouts under one name.
* Conflicting label sets or values.

The snapshot is trusted as the complete formatting instruction.

---

# **18. Falsy and Empty Snapshot Behavior**

## **18.1 Falsy snapshot**

The first operation is:

```js
if (!snapshot) return '';
```

Any falsy snapshot returns an empty string.

Examples:

```js
formatPrometheus(undefined); // ''
formatPrometheus(null);      // ''
formatPrometheus(false);     // ''
formatPrometheus(0);         // ''
formatPrometheus('');        // ''
formatPrometheus(NaN);       // ''
```

## **18.2 Truthy empty snapshot**

A truthy object with no metric entries reaches:

```js
return `${lines.join('\n')}\n`;
```

Because `lines` is empty:

```js
lines.join('\n') === ''
```

The result is one newline character:

```js
formatPrometheus({});
// '\n'
```

The same applies to:

```js
formatPrometheus({
  counters: [],
  gauges: [],
  histograms: [],
});
// '\n'
```

## **18.3 `RedisObservability.prometheus()` on a new registry**

`RedisObservability.prometheus()` always passes a truthy `RedisMetrics.snapshot()` object.

A new registry with no series therefore produces:

```js
'\n'
```

not:

```js
''
```

---

# **19. Complete Direct-Formatting Example**

```js
import {
  formatPrometheus,
} from 'rawnode-redis/observability';

const snapshot = {
  counters: [
    {
      name: 'rawnode_redis_commands_total',
      labels: {
        command: 'GET',
      },
      value: 3,
    },
    {
      name: 'rawnode_redis_commands_total',
      labels: {
        command: 'SET',
      },
      value: '2',
    },
  ],

  gauges: [
    {
      name: 'rawnode_redis_pending_commands',
      labels: {},
      value: 4,
    },
  ],

  histograms: [
    {
      name: 'rawnode_redis_command_duration_seconds',
      labels: {
        command: 'GET',
      },
      buckets: [0.1, 0.5, 1],
      counts: [2, 3, 1, 4],
      sum: 3.25,
      count: 10,
    },
  ],
};

const text = formatPrometheus(snapshot);

console.log(text);
```

Output:

```txt
# TYPE rawnode_redis_commands_total counter
rawnode_redis_commands_total{command="GET"} 3
# TYPE rawnode_redis_commands_total counter
rawnode_redis_commands_total{command="SET"} 2
# TYPE rawnode_redis_pending_commands gauge
rawnode_redis_pending_commands 4
# TYPE rawnode_redis_command_duration_seconds histogram
rawnode_redis_command_duration_seconds_bucket{command="GET",le="0.1"} 2
rawnode_redis_command_duration_seconds_bucket{command="GET",le="0.5"} 5
rawnode_redis_command_duration_seconds_bucket{command="GET",le="1"} 6
rawnode_redis_command_duration_seconds_bucket{command="GET",le="+Inf"} 10
rawnode_redis_command_duration_seconds_sum{command="GET"} 3.25
rawnode_redis_command_duration_seconds_count{command="GET"} 10
```

The actual returned value contains one final newline after the last line.

---

# **20. Formatting a `RedisMetrics` Snapshot**

Using `RedisMetrics` provides the formatter with normalized names, normalized labels, and the expected histogram count model.

```js
import {
  formatPrometheus,
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics = new RedisMetrics({
  prefix: 'checkout_redis',
  maxSeries: 256,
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
);

metrics.observe(
  'command_duration_seconds',
  0.025,
  {
    command: 'GET',
  },
  [0.01, 0.05, 0.1],
);

const snapshot = metrics.snapshot();
const text = formatPrometheus(snapshot);

console.log(text);

// Optional retained-state cleanup.
metrics.reset();
```

The formatter does not mutate or reset the registry.

---

# **21. Using the `RedisObservability` Facade**

`RedisObservability.prometheus()` performs:

```js
formatPrometheus(
  this.metrics.snapshot(),
);
```

Every call therefore creates a fresh metric snapshot before formatting.

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability = new RedisObservability({
  prefix: 'orders_redis',
});

observability.metrics.inc(
  'operations_total',
  1,
  {
    operation: 'lookup',
  },
);

const text = observability.prometheus();

console.log(text);

observability.metrics.reset();
observability.flight.clear();
```

The facade output contains only metrics.

It does not include:

* Current async context.
* Flight-recorder events.
* Health reports.
* Client-native metrics that were not written into `RedisMetrics`.

---

# **22. Current `RawNodeRedis` Delegation**

The current high-level client exposes:

```js
prometheus() {
  return this._observability.prometheus();
}
```

The delegation path is:

```txt
RawNodeRedis.prometheus()
          │
          ▼
RedisObservability.prometheus()
          │
          ▼
RedisMetrics.snapshot()
          │
          ▼
formatPrometheus(snapshot)
          │
          ▼
string
```

The client method is synchronous.

It does not:

* Contact Redis.
* Wait for pending commands.
* Refresh Redis server state.
* Include the client’s separate native metric object automatically.
* Register an HTTP endpoint.
* Cache the previous string.

The text reflects the `RedisMetrics` registry state at the time the method is called.

The client’s automatic calls to that registry are documented as client integration rather than formatter behavior.

---

# **23. HTTP Exposure Boundary**

## **Not Implemented by This Subsystem**

`formatPrometheus()` returns a string only.

It does not determine:

```txt
route path
HTTP method
content type
status code
authentication
authorization
TLS
rate limiting
caching
compression
response-size limits
network binding
```

An application-owned server may return the string as a response body, but that server and its security policy are external integration.

The formatter does not expose itself to a network.

---

# **24. Redis Request and Reply Behavior**

## **Not Applicable**

The formatter performs no Redis command.

| Layer                  | Behavior                   |
| ---------------------- | -------------------------- |
| RawNode Redis sends    | Nothing                    |
| Redis normally replies | Not applicable             |
| RawNode Redis exposes  | A locally generated string |

No Redis socket, RESP frame, reply parser, pending command, or server error participates in formatting.

---

# **25. Input Mutation and Return Ownership**

## **25.1 No intentional snapshot mutation**

The formatter reads snapshot fields but does not assign to them.

It does not alter:

* Metric arrays.
* Entry objects.
* Labels.
* Histogram buckets.
* Histogram counts.
* Values.

## **25.2 Temporary label object**

For each sample containing labels, the formatter creates a new shallow merged object:

```js
{
  ...(labels || {}),
  ...(extra || {}),
}
```

This temporary object is not returned.

## **25.3 Returned string ownership**

The returned string is a complete primitive value.

The formatter retains no reference to it after returning.

## **25.4 Getters and proxies can execute**

Although no mutation is intentional, ordinary JavaScript operations may invoke caller-defined behavior through:

* Snapshot property getters.
* Entry property getters.
* Label getters.
* Proxy traps.
* `Number()` conversion.
* `String()` conversion.
* Iteration hooks.

Those operations can have caller-defined side effects or throw.

---

# **26. Error and Failure Behavior**

`formatPrometheus()` defines no custom error class, code, or message.

All failures are synchronous JavaScript failures.

## **26.1 Error matrix**

| Failure source                                  | Example                                | Behavior                     |
| ----------------------------------------------- | -------------------------------------- | ---------------------------- |
| Counter collection is truthy but not iterable   | `{ counters: {} }`                     | Native synchronous error     |
| Gauge collection is truthy but not iterable     | `{ gauges: {} }`                       | Native synchronous error     |
| Histogram collection is truthy but not iterable | `{ histograms: {} }`                   | Native synchronous error     |
| Null entry                                      | `{ counters: [null] }`                 | Native property-access error |
| Missing histogram buckets                       | Histogram has no `buckets`             | Native property-access error |
| Missing histogram counts                        | Histogram has no `counts`              | Native property-access error |
| Counter/gauge numeric conversion throws         | Symbol or custom conversion            | Same error propagates        |
| Label string conversion throws                  | Custom `toString()` or conversion hook | Same error propagates        |
| Snapshot or entry getter throws                 | Getter or Proxy                        | Same error propagates        |

## **26.2 No validation wrapper**

The function does not catch malformed input and convert it into a RawNode Redis error.

## **26.3 No Promise rejection**

The function returns synchronously.

Errors must be handled with ordinary synchronous control flow when formatting untrusted, manually assembled snapshots:

```js
try {
  const text = formatPrometheus(snapshot);
  console.log(text);
} catch (error) {
  console.error(error);
}
```

Snapshots from the normal `RedisMetrics.snapshot()` path have the expected component-generated structure unless its visible internal Maps were modified directly.

## **26.4 No error event**

The formatter is not an `EventEmitter`.

It emits no:

```txt
error
format
metric
drop
```

events.

---

# **27. Snapshot Trust Model**

The formatter trusts all supplied structure.

It does not verify:

* Metric names.
* Metric-type uniqueness.
* Label-key syntax.
* Label cardinality.
* Histogram boundary order.
* Histogram boundary finiteness.
* Count-array length.
* Count non-negativity.
* Sum consistency.
* Count consistency.
* Duplicate samples.
* Counter monotonicity.
* Numeric finiteness.
* Whether histogram counts are already cumulative.
* Whether generated suffixes collide with other metrics.

The safest built-in input path is:

```txt
RedisMetrics public mutation methods
        │
        ▼
RedisMetrics.snapshot()
        │
        ▼
formatPrometheus()
```

Even through that path, application-chosen metric names, label values, and metric-type usage remain the caller’s responsibility.

---

# **28. Exact Numeric Behavior**

## **28.1 Counters and gauges**

These use:

```js
Number(value) || 0
```

This converts nonnumeric and falsy numeric results to zero.

## **28.2 Histogram bucket counts**

These use:

```js
cumulative += entry.counts[i] || 0;
```

There is no explicit `Number()` call.

With normal numeric counts, the operation is numeric addition.

With manually supplied strings or objects, ordinary JavaScript `+` behavior applies.

For example, a string count can cause string concatenation rather than numeric addition.

## **28.3 Histogram sum and count**

These use:

```js
entry.sum || 0
entry.count || 0
```

They are inserted through template-string conversion.

## **28.4 Non-finite values**

The formatter does not reject:

```txt
Infinity
-Infinity
```

Counter and gauge values emit JavaScript’s text representation.

Histogram boundaries are converted into label strings by `String()`.

> ⚠️ **External Prometheus behavior**
>
> Whether externally supplied non-finite spellings or malformed numeric samples are accepted is controlled by the receiving parser, not this function.

---

# **29. Output-Size Model**

Let:

```txt
C = counter entry count
G = gauge entry count
H = histogram entry count
Bh = finite bucket count for histogram h
```

The generated line count is:

```txt
2C
+ 2G
+ Σ(Bh + 4)
```

The function then adds one final newline character.

This line count does not include any blank separator lines because none are generated.

The byte size also depends on:

* Metric-name lengths.
* Label-key lengths.
* Escaped label-value lengths.
* Numeric text lengths.
* Histogram bucket counts.

No output byte limit is enforced.

---

# **30. Performance Characteristics**

## **30.1 Full synchronous traversal**

The formatter traverses every supplied:

* Counter entry.
* Gauge entry.
* Histogram entry.
* Histogram boundary.
* Emitted label entry.

## **30.2 Full-string allocation**

The implementation:

1. Allocates a `lines` array.
2. Allocates one string for every generated line.
3. Allocates temporary merged-label objects.
4. Allocates escaped label strings.
5. Joins all lines into one complete string.
6. Adds a final newline.

It does not stream lines incrementally.

## **30.3 Repeated label formatting**

Histogram base labels are reformatted for:

```txt
every finite bucket
the +Inf bucket
the sum sample
the count sample
```

There is no per-entry formatted-label cache.

## **30.4 Facade cost**

`RedisObservability.prometheus()` performs a full `RedisMetrics.snapshot()` before formatting.

That snapshot clones:

* Every counter entry.
* Every gauge entry.
* Every histogram entry.
* Every histogram bucket array.
* Every histogram count array.
* Every label object.

The total facade cost therefore includes both snapshot allocation and formatting allocation.

## **30.5 No background work**

There is no interval, worker, stream, cache, or asynchronous exporter.

All work occurs in the caller’s execution stack.

> No benchmark result is established by this subsystem. Measure instrumentation overhead, series cardinality, snapshot cost, formatter allocations, retained flight-record data, and AsyncLocalStorage impact in the deployment environment.

---

# **31. Security and Privacy**

## **31.1 Metric labels are exposed**

Every retained label key and value is inserted into the returned text.

Do not use labels for:

```txt
passwords
Redis credentials
access tokens
session secrets
authorization headers
private connection URLs
personal information not approved for metrics
unrestricted command arguments
full Redis values
```

## **31.2 Metric names are exposed**

Metric names are emitted exactly as stored in the snapshot.

Name sanitization does not constitute redaction.

## **31.3 Escaping is syntax-level only**

Replacing backslashes, line feeds, and quotes does not remove sensitive content.

## **31.4 No output access control**

The formatter does not authenticate or authorize the caller.

Any route exposing the returned text must implement its own security policy.

## **31.5 No output-size limit**

High cardinality, large labels, or large histogram layouts can produce a large response string.

The formatter provides no:

```txt
series filter
byte limit
pagination
streaming
truncation
rate limit
```

## **31.6 Malformed direct input**

A manually assembled snapshot can inject:

* Unsanitized metric names.
* Unsanitized label keys.
* Unexpected line-affecting characters.
* Conflicting type declarations.
* Duplicate samples.

Use trusted, application-controlled snapshots and prefer `RedisMetrics.snapshot()` for the built-in normalized shape.

---

# **32. Runtime and Compatibility**

`prometheus.js` directly imports no Node.js built-in module.

It uses standard JavaScript operations:

```txt
String
Number
Object.entries
object spread
Array iteration
template strings
Array.join
```

The active package contract declares:

```txt
ES modules
Node.js >= 20.0.0
```

## **32.1 Runtime matrix**

| Requirement           | Status                               |
| --------------------- | ------------------------------------ |
| ESM package import    | Required by current package          |
| Node.js runtime       | Required by package contract         |
| Redis server          | Not required                         |
| Redis connection      | Not required                         |
| `AsyncLocalStorage`   | Not required by the formatter itself |
| `node:perf_hooks`     | Not required by the formatter itself |
| Worker threads        | Not required                         |
| Network access        | Not required                         |
| Browser compatibility | Not established by the package       |

The formatter can operate on a manually supplied snapshot without constructing any other observability component.

---

# **33. Practical Usage Guidance**

## **Use `formatPrometheus()` when:**

* A `RedisMetrics` snapshot must become text.
* A test needs deterministic formatting of a supplied snapshot.
* An application-owned endpoint needs a complete response body.
* A custom integration already owns snapshot collection and transport.
* Formatting must remain stateless and synchronous.

## **Use `RedisObservability.prometheus()` when:**

* The application already owns a `RedisObservability` facade.
* The formatter should always operate on a fresh snapshot of that facade’s registry.
* Direct registry access is unnecessary.

## **Use `RawNodeRedis.prometheus()` when:**

* The current high-level client’s built-in observability registry should be formatted.
* The client’s public delegation is preferred over accessing underscore-prefixed internals.

## **Do not use this function as:**

* A Prometheus server.
* A remote-write client.
* A metrics collector.
* A Redis server scraper.
* A validation service.
* A redaction service.
* A distributed metrics aggregator.
* A persistent metrics store.
* An OpenTelemetry exporter.

---

# **34. Common Semantic Traps**

| Assumption                                   | Actual behavior                                                                   |
| -------------------------------------------- | --------------------------------------------------------------------------------- |
| Falsy input produces a newline               | Falsy input returns `''`                                                          |
| Empty object produces an empty string        | A truthy empty object returns `'\n'`                                              |
| One `# TYPE` line is emitted per name        | One is emitted per snapshot entry                                                 |
| Labels are sorted by the formatter           | No formatter-level sort occurs                                                    |
| Label keys are sanitized                     | Only normal `RedisMetrics` ingestion sanitizes them                               |
| Metric names are sanitized                   | The formatter emits `entry.name` directly                                         |
| All numeric fields use `Number()`            | Only counter and gauge values do                                                  |
| Histogram counts are already cumulative      | The expected registry counts are per-bucket and are accumulated during formatting |
| Bucket boundaries are sorted                 | The formatter trusts their supplied order                                         |
| Counts and buckets are validated             | No consistency validation occurs                                                  |
| `_count` is calculated from buckets          | The supplied `entry.count` is emitted separately                                  |
| The `le` label is preserved from base labels | Generated histogram `le` values override it on bucket lines                       |
| Escaping redacts secrets                     | It escapes only selected syntax characters                                        |
| Formatting streams output                    | One full string is built synchronously                                            |
| The text includes health or flight history   | Only counters, gauges, and histograms are read                                    |
| Calling `prometheus()` contacts Redis        | Formatting is entirely local                                                      |
| The formatter registers `/metrics`           | HTTP exposure is external                                                         |

---

# **35. Confirmed Limitations**

| Limitation                           | Consequence                                                  |
| ------------------------------------ | ------------------------------------------------------------ |
| No snapshot validation               | Malformed input can throw or produce malformed text          |
| No metric-name sanitization          | Direct snapshots can emit unsupported names                  |
| No label-key sanitization            | Direct snapshots can emit unsupported label keys             |
| Limited label-value escaping         | Only backslash, LF, and double quote are transformed         |
| No redaction                         | Sensitive values remain visible                              |
| No type-conflict detection           | One name can be emitted under conflicting metric types       |
| No duplicate detection               | Repeated entries produce repeated samples                    |
| Entry-driven metadata                | `# TYPE` lines repeat for multiple label series              |
| No `# HELP`                          | Descriptions are absent                                      |
| No `# UNIT`                          | Unit metadata is absent                                      |
| No timestamps                        | Every sample has value text only                             |
| No exemplars                         | Trace/sample associations are absent                         |
| No summaries                         | Only supplied counters, gauges, and histograms are formatted |
| No native histograms                 | Classic bucket-line expansion is used                        |
| No schema reconciliation             | `_count` and cumulative buckets can disagree                 |
| No bucket sorting                    | Direct input order is preserved                              |
| No bucket/count length check         | A malformed histogram can double-count or omit values        |
| No cumulative-input detection        | Already cumulative counts are accumulated again              |
| No streaming                         | All lines and the final string are allocated in memory       |
| No output-size limit                 | Cardinality and label length directly affect response size   |
| No cache                             | Every call rebuilds the output                               |
| Empty truthy snapshot returns `'\n'` | It does not return `''`                                      |
| No HTTP endpoint                     | Applications must own transport and access control           |
| No persistence                       | Formatted text is not stored by the module                   |
| No network delivery                  | The function sends nothing                                   |
| No events                            | Formatting cannot be observed through listeners              |
| No custom errors                     | Native JavaScript failures propagate synchronously           |

---

# **36. API Summary**

```js
import {
  formatPrometheus,
  RedisMetrics,
  RedisObservability,
} from 'rawnode-redis/observability';

// Direct registry path.
const metrics = new RedisMetrics({
  prefix: 'application_redis',
});

metrics.inc(
  'operations_total',
  1,
  {
    operation: 'GET',
    outcome: 'resolved',
  },
);

metrics.set(
  'pending_commands',
  3,
);

metrics.observe(
  'operation_duration_seconds',
  0.025,
  {
    operation: 'GET',
  },
);

const directText = formatPrometheus(
  metrics.snapshot(),
);

// Facade path.
const observability = new RedisObservability({
  metrics,
});

const facadeText = observability.prometheus();

console.log(directText);
console.log(facadeText);

// Optional retained-state cleanup.
metrics.reset();
observability.flight.clear();
```

The formatter’s operating model is:

```txt
counter/gauge/histogram snapshot
              │
              ▼
entry-driven synchronous formatting
              │
              ├─► # TYPE lines
              ├─► samples
              ├─► escaped label values
              ├─► cumulative histogram buckets
              └─► final newline
              │
              ▼
one complete string
```

`formatPrometheus()` is a stateless text-conversion function. Collection, validation, exposure, transport, access control, persistence, and aggregation remain outside its responsibility.

Reply: “Begin Chapter 10” to continue.
