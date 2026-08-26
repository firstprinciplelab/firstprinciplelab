# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**

## **CHAPTER 13 — Capabilities, Metrics, Snapshots, Health, Diagnostics, and Prometheus**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`
> Supporting current modules: `src/redis/observability/index.js`, `src/redis/observability/RedisMetrics.js`, `src/redis/observability/FlightRecorder.js`, `src/redis/observability/prometheus.js`, `src/redis/topology/ClusterTopology.js`, `src/redis/topology/ClusterNodeRegistry.js`, `src/redis/client.js`
> Source status: Current source verified for this chapter. 

# **1. Overview**

`RedisCluster` exposes six synchronous operational-inspection APIs:

```js
capabilities()
metrics()
snapshot()
health()
prometheus()
diagnostics()
```

Together, they provide several different views of the coordinator:

| API              | Primary purpose                                                                                    | Network operation | Return                  |
| ---------------- | -------------------------------------------------------------------------------------------------- | ----------------: | ----------------------- |
| `capabilities()` | Reports the coordinator’s configured and implemented feature surface                               |                No | Plain object            |
| `metrics()`      | Returns RawNode Redis Cluster counters plus topology and metric-series snapshots                   |                No | Plain object            |
| `snapshot()`     | Produces a broad coordinator, topology, registry, capability, and metric view                      |                No | Plain object            |
| `health()`       | Produces liveness, readiness, and topology-age status                                              |                No | Plain object            |
| `prometheus()`   | Formats the observability metric series as Prometheus text                                         |                No | String                  |
| `diagnostics()`  | Returns a controller for recent flight records, full observability snapshots, and history clearing |                No | Public-by-return object |

These methods inspect current in-memory state. They do not:

* Connect the cluster.
* Refresh topology.
* Ping Redis.
* Verify server commands or versions.
* Create monitoring sockets.
* Start an HTTP metrics endpoint.
* Validate every topology node.
* Mutate Redis data.

The only state-changing operation in this group is:

```js
cluster.diagnostics().clear();
```

which clears retained cluster flight-recorder entries.

---

# **2. What Problems Do These Operational Surfaces Solve?**

## **✔ Challenge 1 — Configuration and server capability are different concepts**

An application needs to know what the `RedisCluster` coordinator reports that it can orchestrate, while avoiding the false conclusion that every connected Redis node has been probed for every feature.

`capabilities()` reports the coordinator surface and selected configuration signals.

## **✔ Challenge 2 — Logical commands and physical attempts are not the same metric**

One logical application command may require:

* An initial attempt.
* A `MOVED` retry.
* An `ASK` retry.
* One or more transient retries.

`metrics()` preserves attempt-oriented coordinator counters while the observability metric registry separately records selected logical outcomes.

## **✔ Challenge 3 — Topology state and instantiated client state differ**

A topology can describe nodes for which no standalone registry client has been created yet.

`snapshot()` reports both:

```txt
current topology snapshot
current registry-client snapshot
```

so operators can distinguish discovered nodes from instantiated clients.

## **✔ Challenge 4 — Readiness is not the same as topology freshness**

The coordinator can remain ready while using a topology whose age has crossed the configured health threshold.

`health()` separates:

```txt
liveness
readiness
topology freshness
topology completeness
per-node registry state
```

## **✔ Challenge 5 — Counters alone do not explain recent failures**

A counter such as:

```txt
errors = 3
```

does not identify the command, slot, endpoint sequence, or error text.

The flight recorder retains selected topology and terminal command records for recent operational diagnosis.

## **✔ Challenge 6 — Metrics need an exporter-friendly representation**

`prometheus()` converts the internal metric-series snapshot into text that an application can expose through its own HTTP or monitoring integration.

---

# **3. Operational Data Model**

```txt
RedisCluster
    │
    ├─ _metrics
    │     └─ fixed coordinator counters
    │
    ├─ topology
    │     └─ ClusterTopology.snapshot()
    │
    ├─ registry
    │     └─ ClusterNodeRegistry.snapshot()
    │
    └─ _observability
          │
          ├─ RedisMetrics
          │     ├─ counters
          │     ├─ gauges
          │     └─ histograms
          │
          ├─ FlightRecorder
          │     └─ bounded recent-event ring
          │
          └─ AsyncLocalStorage context
```

The public methods compose these layers differently:

```txt
capabilities()
  └─ configuration and coordinator flags

metrics()
  ├─ fixed coordinator counters
  ├─ topology snapshot
  └─ RedisMetrics snapshot

snapshot()
  ├─ lifecycle state
  ├─ capabilities()
  ├─ topology snapshot
  ├─ registry snapshot
  └─ metrics()

health()
  ├─ closed/ready state
  ├─ topology age
  ├─ topology completeness
  └─ registry snapshot

prometheus()
  └─ formatted RedisMetrics snapshot

diagnostics()
  ├─ recent FlightRecorder records
  ├─ full RedisObservability snapshot
  └─ FlightRecorder clear
```

> **Important separation**
>
> `prometheus()` formats the `RedisMetrics` registry. It does not automatically format every fixed counter returned by `metrics()`.

---

# **4. Observability Construction and Configuration**

The cluster constructor always creates a `RedisObservability` instance:

```js
this._observability = new RedisObservability({
  ...(options.observability || {}),
  enabled:
    options.observability?.enabled !== false,
});
```

The default observability components are:

* One `AsyncLocalStorage` context.
* One `RedisMetrics` registry.
* One `FlightRecorder`.

The default metrics registry and flight recorder are enabled unless:

```js
observability.enabled === false
```

The observability implementation exposes a metrics snapshot, bounded flight records, current context capture, and Prometheus formatting. 

## **4.1 Relevant `observability` options**

| Option             | Used by                               |                      Default | Meaning                                                                     |
| ------------------ | ------------------------------------- | ---------------------------: | --------------------------------------------------------------------------- |
| `enabled`          | Default metrics and flight components |     `true` in `RedisCluster` | Disables default metric recording and flight recording when exactly `false` |
| `prefix`           | `RedisMetrics`                        |            `'rawnode_redis'` | Metric-name prefix                                                          |
| `prometheusPrefix` | `RedisMetrics`                        | Used when `prefix` is absent | Alternate prefix option                                                     |
| `maxSeries`        | `RedisMetrics`                        |   `4_096`, with minimum `32` | Maximum admitted counter, gauge, and histogram series combined              |
| `limit`            | `FlightRecorder`                      |                        `512` | Retained flight-record capacity                                             |
| `historyLimit`     | `FlightRecorder`                      |  Used when `limit` is absent | Alternate flight-record capacity                                            |
| `context`          | `RedisObservability`                  |      New `AsyncLocalStorage` | Custom context store when it is an `AsyncLocalStorage` instance             |
| `metrics`          | `RedisObservability`                  |           New `RedisMetrics` | Custom `RedisMetrics` instance                                              |
| `flight`           | `RedisObservability`                  |         New `FlightRecorder` | Custom `FlightRecorder` instance                                            |

## **4.2 Disabling selected components**

To disable both default metrics and flight recording:

```js
{
  observability: {
    enabled: false,
  },
}
```

To retain metrics while disabling only the default flight recorder:

```js
{
  observability: {
    limit: 0,
  },
}
```

> **Option behavior**
>
> A boolean option named `observability.metrics: false` does not disable the default `RedisMetrics` instance in the current implementation. The default metrics registry reads `enabled`, while `metrics` has special meaning only when it contains an actual `RedisMetrics` instance.

## **4.3 Custom instances**

When `options.observability.metrics` is already a `RedisMetrics` instance, that instance is retained.

Likewise, a supplied `FlightRecorder` instance is retained.

The cluster-level computed `enabled` value does not reconfigure an already constructed custom instance.

## **4.4 No public cluster observability reset**

`RedisMetrics` has an internal `reset()` method, but `RedisCluster` does not expose:

```txt
resetMetrics()
resetObservability()
```

The cluster’s fixed counters also have no public reset API.

---

# **5. `capabilities()`**

## **5.1 Signature**

```js
capabilities(): RedisClusterCapabilities
```

## **5.2 Contract**

| Characteristic              | Behavior                     |
| --------------------------- | ---------------------------- |
| Classification              | Public instance API          |
| Parameters                  | None                         |
| Return                      | Newly allocated plain object |
| Promise                     | No                           |
| Redis request               | None                         |
| Requires readiness          | No                           |
| Mutates cluster             | No                           |
| Throws target-defined error | No                           |
| Stability                   | Public operational API       |

## **5.3 Return shape**

```js
{
  standalone: false,
  cluster: true,
  sentinel: false,
  protocol: this.protocol,
  resp3: this.protocol === 3,
  tls: !!this.options.tls,
  acl:
    !!this.options.username ||
    !!this.options.password,
  functions: true,
  streams: true,
  scripting: true,
  pubsub: true,
  shardedPubSub: true,
  rolePools: true,
  readPolicy: this.options.readPolicy,
}
```

The complete object is constructed directly by the target module. 

## **5.4 Capability matrix**

| Field           |               Reported value | What it means                                      | What it does not prove                                          |                                    |                                                         |
| --------------- | ---------------------------: | -------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------- |
| `standalone`    |                      `false` | This object is not the standalone coordinator mode | It does not inspect every registry client                       |                                    |                                                         |
| `cluster`       |                       `true` | This is the cluster coordinator                    | It does not prove Redis Cluster discovery has succeeded         |                                    |                                                         |
| `sentinel`      |                      `false` | This coordinator is not the Sentinel coordinator   | It does not probe Sentinel availability                         |                                    |                                                         |
| `protocol`      |            `options.protocol |                                                    | 2`                                                              | Reported configured protocol value | It does not query the protocol negotiated by every node |
| `resp3`         |             `protocol === 3` | True only for numeric `3`                          | It does not prove every server supports RESP3                   |                                    |                                                         |
| `tls`           |     Boolean of `options.tls` | A truthy TLS option was supplied                   | It does not prove a TLS connection succeeded                    |                                    |                                                         |
| `acl`           | Boolean username or password | Credential-related options are present             | It does not prove authentication succeeded                      |                                    |                                                         |
| `functions`     |                       `true` | FunctionManager integration is exposed             | It does not probe Redis Function support or permission          |                                    |                                                         |
| `streams`       |                       `true` | StreamManager integration is exposed               | It does not probe command support or server configuration       |                                    |                                                         |
| `scripting`     |                       `true` | ScriptManager integration is exposed               | It does not prove scripts are loaded on every master            |                                    |                                                         |
| `pubsub`        |                       `true` | Regular Pub/Sub APIs are present                   | It does not prove message propagation across nodes              |                                    |                                                         |
| `shardedPubSub` |                       `true` | Sharded Pub/Sub APIs are present                   | It does not probe Redis version or command permission           |                                    |                                                         |
| `rolePools`     |                       `true` | Dedicated-role APIs are present                    | It does not mean a role pool currently exists                   |                                    |                                                         |
| `readPolicy`    |          Stored option value | Reports current cluster-level configuration        | It does not report per-command overrides or validate the policy |                                    |                                                         |

## **5.5 Protocol type nuance**

The getter is:

```js
get protocol() {
  return this.options.protocol || 2;
}
```

The RESP3 field uses strict numeric comparison:

```js
resp3: this.protocol === 3
```

Therefore:

| `options.protocol` | `capabilities().protocol` | `capabilities().resp3` |
| ------------------ | ------------------------: | ---------------------: |
| Omitted            |                       `2` |                `false` |
| `2`                |                       `2` |                `false` |
| `3`                |                       `3` |                 `true` |
| `'3'`              |                     `'3'` |                `false` |
| `0`                |                       `2` |                `false` |

Use numeric protocol values when capability reporting must identify RESP3.

## **5.6 Declarative, not negotiated**

`capabilities()` can be called before `connect()`:

```js
const capabilities = cluster.capabilities();
```

The result is based on the coordinator implementation and supplied options. It contains no readiness or server-version field.

Mutating the returned object does not update the cluster:

```js
const capabilities = cluster.capabilities();

capabilities.cluster = false;

console.log(
  cluster.capabilities().cluster,
); // true
```

---

# **6. `metrics()`**

## **6.1 Signature**

```js
metrics(): RedisClusterMetrics
```

## **6.2 Contract**

| Characteristic          | Behavior                     |
| ----------------------- | ---------------------------- |
| Classification          | Public instance API          |
| Parameters              | None                         |
| Return                  | Newly allocated plain object |
| Promise                 | No                           |
| Redis request           | None                         |
| Requires readiness      | No                           |
| Mutates counters        | No                           |
| Includes node registry  | No                           |
| Includes flight records | No                           |
| Stability               | Public operational API       |

## **6.3 Return shape**

```js
{
  commands,
  errors,
  moved,
  ask,
  transientRetries,
  topologyRefreshes,
  topologyFailures,
  pipelines,
  scatteredCommands,

  topology:
    this.topology?.snapshot() || null,

  observability:
    this._observability.metrics.snapshot(),
}
```

The fixed counters are copied from the internal `_metrics` object.

The topology and observability portions are fresh snapshots.

---

# **7. Fixed Coordinator Counter Semantics**

The fixed counters are initialized to zero during construction and retained for the lifetime of the cluster instance.

| Counter             | Increment condition                                                     | Important exclusions                                                                                                                   |
| ------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `commands`          | One routed command attempt after node-client acquisition                | Does not count topology commands, cluster-pipeline items, scatter-group commands, or commands sent directly through a role/node client |
| `errors`            | Terminal routed errors processed through the cluster wrapping branch    | Does not count every rejection path                                                                                                    |
| `moved`             | Every parsed `MOVED` response in the routed loop                        | Immediate topology patch is not a separate count                                                                                       |
| `ask`               | Every parsed `ASK` response in the routed loop                          | The `ASKING` command itself is not another cluster attempt                                                                             |
| `transientRetries`  | Every transient response approved for retry                             | Denied or exhausted transient responses are not counted here                                                                           |
| `topologyRefreshes` | A full topology refresh reaches its success-accounting stage            | An immediate one-slot `MOVED` patch does not increment it                                                                              |
| `topologyFailures`  | A full refresh reaches `_doRefresh()`’s catch path                      | A failed SHARDS attempt followed by successful SLOTS fallback is not a topology failure                                                |
| `pipelines`         | A non-empty cluster pipeline completes all endpoint groups successfully | Builder creation, empty pipelines, and failed pipelines are excluded                                                                   |
| `scatteredCommands` | A `scatter()` plan completes                                            | It counts plans, not input keys, groups, or network commands                                                                           |

## **7.1 `commands` counts attempts**

A command that succeeds on its third routed attempt contributes:

```txt
commands += 3
```

The attempts can include:

* Initial route.
* Forced `MOVED` route.
* Forced `ASK` route.
* Approved transient retries.

Node selection or registry acquisition failures that occur before the attempt record and counter increment are not counted as command attempts.

## **7.2 ASK accounting**

One cluster ASK attempt can send two Redis commands through the leased node client:

```txt
ASKING
original command
```

The cluster’s fixed `commands` counter increases once for that attempt.

The underlying standalone node client can count both Redis commands in its own metrics.

## **7.3 `errors` is not every failed operation**

The `errors` counter increases only in the routed terminal-error branch that:

1. Calls `wrapRedisError()`.
2. Attaches route history.
3. Sets `retryable = false`.

It does not directly count:

* `REDIS_CLUSTER_REDIRECT_LIMIT`.
* Retry-delay aborts.
* Pipeline group failures.
* Cross-slot helper failures.
* Seed failures.
* Topology-refresh failures.
* Role-pool failures.
* Subscription readiness failures.
* Direct node-command failures.
* Errors thrown while processing a redirection before the terminal wrapper.

## **7.4 Pipeline and scatter accounting**

`pipelines` counts successful cluster pipeline calls.

It does not count:

* Endpoint groups.
* Commands inside the pipeline.
* Standalone node pipelines.

`scatteredCommands` counts successful grouping-plan creation.

For example:

```js
await cluster.mgetAcrossSlots(keys);
```

increments `scatteredCommands` when its `scatter()` phase succeeds, even if a later node-level `MGET` rejects.

## **7.5 No public reset**

The counters are monotonic for the cluster instance’s lifetime.

Calling:

```js
await cluster.close();
```

does not reset them.

---

# **8. Observability Metric Snapshot**

`metrics().observability` is produced by `RedisMetrics.snapshot()`.

Its shape is:

```js
{
  enabled,
  prefix,
  createdAt,
  uptimeMs,
  droppedSeries,

  counters: [
    {
      name,
      labels,
      value,
    },
  ],

  gauges: [
    {
      name,
      labels,
      value,
    },
  ],

  histograms: [
    {
      name,
      labels,
      buckets,
      counts,
      sum,
      count,
    },
  ],
}
```

Metric entries and histogram arrays are copied when the snapshot is created. 

## **8.1 Metric naming**

Metric names are sanitized by replacing characters outside:

```txt
a–z
A–Z
0–9
_
:
```

with underscores.

The prefix is added unless the supplied name already begins with:

```txt
<prefix>_
```

The default prefix is:

```txt
rawnode_redis
```

## **8.2 Labels**

Label keys are:

* Sorted.
* Sanitized with the same name rule.
* Converted to strings.

Labels with these values are omitted:

```txt
undefined
null
''
```

## **8.3 Series bound**

The default maximum is:

```txt
4,096 series
```

across counters, gauges, and histograms combined.

The minimum accepted configuration is:

```txt
32 series
```

When a new series is rejected by the cap:

```txt
droppedSeries
```

increases.

Existing admitted series can continue to update.

## **8.4 Histogram buckets**

The default histogram boundaries are seconds:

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
+Inf
```

`RedisCluster` uses the default boundaries for:

```txt
topology_refresh_seconds
```

---

# **9. Metric Series Recorded by `RedisCluster`**

The cluster coordinator records the following metric series directly:

| Series before prefixing    | Type      | Labels                           | Increment / observation                                   |
| -------------------------- | --------- | -------------------------------- | --------------------------------------------------------- |
| `commands_total`           | Counter   | `command`, `outcome="resolved"`  | A logical routed command eventually resolves successfully |
| `command_errors_total`     | Counter   | `command`                        | A routed command enters the terminal wrapping branch      |
| `moved_total`              | Counter   | None                             | A `MOVED` response is parsed                              |
| `ask_total`                | Counter   | None                             | An `ASK` response is parsed                               |
| `topology_refresh_total`   | Counter   | `outcome="success"` or `"error"` | A full topology refresh succeeds or fails                 |
| `topology_refresh_seconds` | Histogram | None                             | A full topology refresh succeeds                          |

## **9.1 Logical success versus attempt count**

The following two values intentionally measure different things:

```txt
metrics().commands
metrics().observability counters:
  rawnode_redis_commands_total
```

| Metric                               | Meaning                                    |
| ------------------------------------ | ------------------------------------------ |
| Fixed `commands`                     | Routed attempts                            |
| `commands_total{outcome="resolved"}` | Logical commands that eventually succeeded |

For one command that succeeds after two redirects:

```txt
fixed commands counter: 3
resolved commands series: 1
```

## **9.2 No direct Prometheus series for several fixed counters**

The target does not directly record observability series for:

```txt
transientRetries
pipelines
scatteredCommands
```

Those values are available through `metrics()`, but they are absent from `prometheus()` unless another component using the same metrics registry records correspondingly named series.

## **9.3 Failed refresh duration**

The topology duration histogram is observed only on the success path.

A failed refresh increases:

```txt
topology_refresh_total{outcome="error"}
```

but does not add a duration observation.

## **9.4 SHARDS fallback accounting**

When `CLUSTER SHARDS` fails but `CLUSTER SLOTS` succeeds:

```txt
fixed topologyRefreshes += 1
topology_refresh_total{outcome="success"} += 1
fixed topologyFailures unchanged
```

The SHARDS message is retained in the successful flight record.

## **9.5 Post-commit listener failure**

A full refresh updates the success counter and metric before emitting the `topology` event.

If a synchronous application `topology` listener throws afterward, the outer refresh catch can also:

```txt
topologyFailures += 1
topology_refresh_total{outcome="error"} += 1
```

The new topology may already be installed.

Keep topology listeners non-throwing.

---

# **10. Fixed Counters Versus Metric-Series Registry**

| Concern                                    | Fixed `_metrics` counters | `RedisMetrics` registry                                         |
| ------------------------------------------ | ------------------------- | --------------------------------------------------------------- |
| Public exposure                            | `metrics()`               | `metrics().observability`, `prometheus()`, diagnostics snapshot |
| Field shape                                | Fixed numeric properties  | Named labeled series                                            |
| Cardinality                                | Constant                  | Bounded by `maxSeries`                                          |
| Labels                                     | No                        | Yes                                                             |
| Histograms                                 | No                        | Yes                                                             |
| Prefix                                     | No                        | Yes                                                             |
| Reset through cluster API                  | No                        | No                                                              |
| Included in Prometheus                     | Not automatically         | Yes                                                             |
| Includes topology snapshot                 | `metrics()` adds it       | No                                                              |
| Includes uptime                            | No                        | Yes                                                             |
| Disabled by `observability.enabled: false` | No                        | Yes                                                             |
| Retained after cluster close               | Yes                       | Yes                                                             |

Disabling observability does not disable the fixed cluster counters.

---

# **11. `snapshot()`**

## **11.1 Signature**

```js
snapshot(): RedisClusterSnapshot
```

## **11.2 Contract**

| Characteristic                      | Behavior                     |
| ----------------------------------- | ---------------------------- |
| Classification                      | Public instance API          |
| Parameters                          | None                         |
| Return                              | Newly allocated plain object |
| Promise                             | No                           |
| Redis request                       | None                         |
| Requires readiness                  | No                           |
| Includes health result              | No                           |
| Includes diagnostics flight history | No                           |
| Mutates cluster                     | No                           |
| Stability                           | Public operational API       |

## **11.3 Return shape**

```js
{
  status: this.status,
  ready: this.ready,
  capabilities: this.capabilities(),

  topology:
    this.topology?.snapshot() || null,

  registry:
    this.registry.snapshot(),

  metrics:
    this.metrics(),
}
```

## **11.4 Top-level fields**

| Field          | Meaning                                 |
| -------------- | --------------------------------------- |
| `status`       | Raw coordinator lifecycle status string |
| `ready`        | Raw `ready` boolean                     |
| `capabilities` | Fresh `capabilities()` result           |
| `topology`     | Current topology summary or `null`      |
| `registry`     | Current registry-client summary         |
| `metrics`      | Fresh `metrics()` result                |

## **11.5 Raw readiness**

`snapshot().ready` is the raw boolean, not:

```js
cluster.isReady()
```

During topology refresh:

```txt
snapshot().status === 'refreshing'
snapshot().ready === true
cluster.isReady() === false
```

## **11.6 Duplicated topology summary**

The snapshot contains topology information twice:

```txt
snapshot.topology
snapshot.metrics.topology
```

Each is generated independently.

Because topology age is calculated at snapshot time, their:

```txt
ageMs
```

values can differ slightly.

## **11.7 Snapshot is not a transactional capture**

The method performs several synchronous calls in sequence:

```txt
capabilities()
topology.snapshot()
registry.snapshot()
metrics()
```

It does not lock the coordinator against concurrent lifecycle or topology activity.

The returned sections represent closely timed observations, not a source-defined atomic operational transaction.

---

# **12. Topology Snapshot Shape**

When a topology exists, the current `ClusterTopology.snapshot()` returns:

```js
{
  generation,
  createdAt,
  ageMs,
  source,
  complete,
  coveredSlots,
  missingSlots,

  nodes: [
    {
      id,
      role,
      masterId,
      endpoint,
      announced,
      health,
    },
  ],

  errors,
}
```

The topology snapshot omits the complete 16,384-entry slot table. 

## **12.1 Topology field matrix**

| Field          | Meaning                                                        |
| -------------- | -------------------------------------------------------------- |
| `generation`   | Topology generation assigned by refresh or `MOVED` patching    |
| `createdAt`    | Topology object creation timestamp                             |
| `ageMs`        | `Date.now() - createdAt`                                       |
| `source`       | Examples include `CLUSTER SHARDS`, `CLUSTER SLOTS`, or `MOVED` |
| `complete`     | Whether all 16,384 slots have route entries                    |
| `coveredSlots` | Number of covered slots                                        |
| `missingSlots` | `16_384 - coveredSlots`                                        |
| `nodes`        | Topology master and replica summaries                          |
| `errors`       | Parser diagnostics retained by the topology                    |

## **12.2 Topology snapshot versus live topology**

The snapshot does not expose:

```txt
topology.slots
route(slot)
node(id)
masters()
replicas()
```

Use the public `cluster.topology` object when actual route lookup is required, treating it as read-only application state.

---

# **13. Registry Snapshot Shape**

`ClusterNodeRegistry.snapshot()` returns:

```js
{
  closed,
  size,

  nodes: [
    {
      id,
      metadata,
      ready,
      health,
    },
  ],
}
```

Its node list contains only registry clients that currently exist, not every node described by the topology. 

## **13.1 Registry field matrix**

| Field              | Meaning                                          |
| ------------------ | ------------------------------------------------ |
| `closed`           | Whether the registry has been closed             |
| `size`             | Number of currently retained standalone clients  |
| `nodes`            | One entry per instantiated registry client       |
| `nodes[].id`       | Canonical endpoint identifier                    |
| `nodes[].metadata` | Registry metadata for that client                |
| `nodes[].ready`    | Whether `client.isReady()` returned exact `true` |
| `nodes[].health`   | Result of `client.health()`, or `null`           |

## **13.2 Topology node count and registry size can differ**

A ready cluster can have:

```txt
topology.nodes.length > registry.size
```

because node clients are created on demand.

Conversely, the registry can retain clients no longer referenced by the current topology until a separate removal or shutdown path closes them.

## **13.3 Default node-client health**

With the current default `RawNodeRedis` registry client, the delegated health object can include:

```txt
status
liveness
readiness
probes
ready
pending
pressure
publisherReady
connection
pools
jsonStringify
pubsub
trackingCache
lastError
```

A custom `clientFactory` can produce a different health shape.

## **13.4 Treat snapshots as read-only**

Most snapshot structures are fresh plain objects.

However, the registry currently returns its stored `metadata` object by reference rather than cloning it.

Do not mutate:

```js
snapshot.registry.nodes[i].metadata
```

or:

```js
health.nodes.nodes[i].metadata
```

Treat all operational outputs as read-only.

---

# **14. `health()`**

## **14.1 Signature**

```js
health(): RedisClusterHealth
```

## **14.2 Contract**

| Characteristic                               | Behavior                     |
| -------------------------------------------- | ---------------------------- |
| Classification                               | Public instance API          |
| Parameters                                   | None                         |
| Return                                       | Newly allocated plain object |
| Promise                                      | No                           |
| Redis request                                | None                         |
| Triggers topology refresh                    | No                           |
| Requires readiness                           | No                           |
| Aggregates node health into top-level status | No                           |
| Mutates cluster                              | No                           |
| Stability                                    | Public operational API       |

## **14.3 Return shape**

```js
{
  status,
  liveness,
  readiness,
  topologyAgeMs,
  topologyComplete,
  nodes: this.registry.snapshot(),
}
```

## **14.4 Status algorithm**

```js
const topologyAge = this.topology
  ? Date.now() - this.topology.createdAt
  : Infinity;

const maxAge = Math.max(
  1_000,
  Number(
    this.options.topologyMaxAgeMs ||
    this.options.topologyRefreshIntervalMs * 3 ||
    90_000
  )
);
```

Status is then selected as:

```txt
_closed === true
        │
        └─► status = closed
             liveness = failed
             readiness = not_ready

not closed and ready === false
        │
        └─► status = not_ready
             liveness = ok
             readiness = not_ready

not closed, ready, topologyAge > maxAge
        │
        └─► status = degraded
             liveness = ok
             readiness = ready

not closed, ready, topology fresh
        │
        └─► status = ok
             liveness = ok
             readiness = ready
```

---

# **15. Health Status Matrix**

| Coordinator condition                      | `status`                  | `liveness` | `readiness` |
| ------------------------------------------ | ------------------------- | ---------- | ----------- |
| Constructed but not connected              | `not_ready`               | `ok`       | `not_ready` |
| Initial seed connection active             | `not_ready`               | `ok`       | `not_ready` |
| Ready with fresh topology                  | `ok`                      | `ok`       | `ready`     |
| Ready with stale topology                  | `degraded`                | `ok`       | `ready`     |
| Refreshing with fresh topology             | `ok`                      | `ok`       | `ready`     |
| Refreshing with stale topology             | `degraded`                | `ok`       | `ready`     |
| Ready with an accepted incomplete topology | `ok` or `degraded` by age | `ok`       | `ready`     |
| All startup seeds exhausted                | `not_ready`               | `ok`       | `not_ready` |
| Explicit close in progress                 | `closed`                  | `failed`   | `not_ready` |
| Explicit close complete                    | `closed`                  | `failed`   | `not_ready` |

## **15.1 Refreshing-state distinction**

During topology refresh:

```txt
cluster.ready === true
cluster.status === 'refreshing'
cluster.isReady() === false
health().readiness === 'ready'
```

`health()` uses the raw `ready` boolean rather than the stricter `isReady()` predicate.

## **15.2 Seed-exhaustion distinction**

After all startup seeds fail:

```txt
cluster.status === 'closed'
cluster._closed === false
cluster.ready === false
```

Therefore:

```txt
cluster.isClosed() === true
```

while:

```txt
cluster.health().status === 'not_ready'
cluster.health().liveness === 'ok'
```

The health method reserves its `closed`/`failed` result for the internal `_closed` marker set by coordinated shutdown.

---

# **16. Topology Staleness Threshold**

## **16.1 Default threshold**

With the built-in topology refresh interval:

```txt
30,000 ms
```

and no explicit maximum-age option:

```txt
maxAge = 30,000 × 3 = 90,000 ms
```

## **16.2 Explicit threshold**

```js
const cluster = createCluster(nodes, {
  topologyMaxAgeMs: 120_000,
});
```

The health status becomes degraded when:

```txt
topologyAgeMs > 120,000
```

The comparison is strict. At exactly the threshold, status remains `ok`.

## **16.3 Minimum threshold**

The effective value is clamped to at least:

```txt
1,000 ms
```

## **16.4 Periodic refresh disabled**

When:

```js
{
  topologyRefreshIntervalMs: 0,
}
```

and no truthy `topologyMaxAgeMs` is supplied, the expression falls back to:

```txt
90,000 ms
```

A manually refreshed cluster can therefore become degraded after 90 seconds unless an explicit topology maximum age is configured.

## **16.5 Option normalization limitations**

`topologyMaxAgeMs` is not validated by the constructor.

Use a finite positive number.

A truthy non-numeric value can produce:

```js
maxAge === NaN
```

and this comparison:

```js
topologyAge > NaN
```

is always false, preventing age-based degradation.

## **16.6 Wall-clock age**

Topology age uses:

```js
Date.now()
```

rather than a monotonic timer.

System-clock movement can influence the reported age.

---

# **17. Health Interpretation Boundaries**

## **17.1 Completeness does not determine status**

The returned object includes:

```js
topologyComplete:
  this.topology?.complete === true
```

but `topologyComplete` is not included in the `status` decision.

A fresh, ready, incomplete topology can report:

```js
{
  status: 'ok',
  readiness: 'ready',
  topologyComplete: false,
}
```

## **17.2 Node health does not determine top-level status**

The registry snapshot is returned under:

```js
health.nodes
```

but node health is not aggregated into the top-level `status`.

One or more node clients can be unhealthy while the cluster-level result remains:

```txt
status = ok
```

when the raw ready flag is true and the topology is fresh.

Applications requiring stricter policy must inspect:

```js
const health = cluster.health();

health.nodes.nodes;
```

## **17.3 `nodes` contains a registry snapshot**

Despite its name:

```js
health.nodes
```

is not directly an array.

Its shape is:

```js
{
  closed,
  size,
  nodes: [...],
}
```

The actual registry-node array is:

```js
health.nodes.nodes
```

## **17.4 No active probe**

`health()` does not send:

```txt
PING
ROLE
CLUSTER INFO
CLUSTER SLOTS
CLUSTER SHARDS
```

A fresh health result means that current in-memory state satisfies the local algorithm. It is not an active server probe.

## **17.5 Pre-topology age**

Before a topology exists:

```js
health().topologyAgeMs === Infinity
```

JavaScript JSON serialization converts non-finite numbers such as `Infinity` to `null`.

An HTTP JSON response created before topology discovery can therefore contain:

```json
{
  "topologyAgeMs": null
}
```

---

# **18. `diagnostics()`**

## **18.1 Signature**

```js
diagnostics(): RedisClusterDiagnostics
```

## **18.2 Contract**

| Characteristic        | Behavior                                         |
| --------------------- | ------------------------------------------------ |
| Classification        | Public instance API                              |
| Return classification | Public-by-return API                             |
| Parameters            | None                                             |
| Return                | Newly allocated object containing three closures |
| Promise               | No                                               |
| Redis request         | None                                             |
| Requires readiness    | No                                               |
| Mutates state         | Only through `clear()`                           |
| Stability             | Public operational API                           |

## **18.3 Returned controller**

```js
{
  recent(limit),
  snapshot(),
  clear(),
}
```

| Member       | Signature        | Return                                         | Side effect                    |
| ------------ | ---------------- | ---------------------------------------------- | ------------------------------ |
| `recent()`   | `recent(limit?)` | Array of retained flight records, newest first | None                           |
| `snapshot()` | `snapshot()`     | Full observability snapshot                    | None                           |
| `clear()`    | `clear()`        | `undefined`                                    | Clears retained flight history |

The object contains closures over the cluster’s internal observability instance.

Calling `diagnostics()` again returns another controller over the same underlying metrics and flight recorder.

---

# **19. Flight-Recorder Model**

The default flight recorder is a bounded circular buffer.

```txt
new record
    │
    ▼
next ring position
    │
    ├─ buffer not full ─► size increases
    └─ buffer full ─────► oldest entry overwritten
```

The default retained-record limit is:

```txt
512
```

Each record has the shape:

```js
{
  sequence,
  type,
  at,
  data,
}
```

The record object itself is frozen. Its nested `data` object is not deeply cloned or frozen. 

## **19.1 Record fields**

| Field      | Meaning                                          |
| ---------- | ------------------------------------------------ |
| `sequence` | Monotonically increasing recorder-local sequence |
| `type`     | String event type                                |
| `at`       | `Date.now()` timestamp                           |
| `data`     | Recorded payload, including captured context     |

## **19.2 Ordering**

`recent()` returns newest records first.

It does not return chronological oldest-first order.

## **19.3 Default snapshot depth**

`FlightRecorder.snapshot()` includes at most the newest:

```txt
100 records
```

by default, even when more records remain retained in the ring.

Use:

```js
cluster.diagnostics().recent();
```

to obtain all currently retained records.

## **19.4 `recent(limit)` behavior**

| `limit`                       | Behavior                                                                           |
| ----------------------------- | ---------------------------------------------------------------------------------- |
| Omitted                       | Returns all retained records                                                       |
| Positive number below size    | Returns that many newest records                                                   |
| Greater than current size     | Returns all retained records                                                       |
| `0`                           | Returns all retained records because the implementation falls back to current size |
| Negative number               | Returns an empty array                                                             |
| Non-numeric falsey conversion | Falls back to current size                                                         |

## **19.5 `clear()` behavior**

`clear()` resets:

```txt
ring entries
cursor
current size
```

It does not reset:

```txt
sequence
metrics
metric-series uptime
droppedSeries
cluster fixed counters
topology
registry state
```

The next record continues with a sequence greater than the last pre-clear record.

---

# **20. Flight Records Created by `RedisCluster`**

The current cluster coordinator directly creates three flight-record types:

| Record type              | When recorded                                     | Data fields                                           |
| ------------------------ | ------------------------------------------------- | ----------------------------------------------------- |
| `cluster:topology`       | A full topology refresh reaches success recording | `context`, `reason`, `topology`, `shardsError`        |
| `cluster:topology-error` | A full topology refresh reaches its catch path    | `context`, `reason`, `error`                          |
| `cluster:command-error`  | A routed command enters terminal error wrapping   | `context`, `command`, `slot`, `routeHistory`, `error` |

## **20.1 Successful routed commands**

A successful routed command updates:

```txt
commands_total
```

but does not create a flight record in this target.

## **20.2 Redirect records**

`MOVED` and `ASK` increment metric counters.

They are not recorded as separate flight events.

If the logical command ultimately fails through the terminal wrapper, its `routeHistory` can contain the redirect information inside:

```txt
cluster:command-error
```

## **20.3 Pipeline and scatter records**

The cluster target does not create flight records for:

```txt
pipeline success
pipeline failure
scatter plan
cross-slot helper completion
```

## **20.4 Node diagnostics are separate**

`cluster.diagnostics()` does not aggregate the diagnostics recorders owned by individual standalone registry clients.

It exposes only the cluster coordinator’s `RedisObservability`.

---

# **21. Observability Snapshot**

```js
cluster.diagnostics().snapshot();
```

returns:

```js
{
  metrics:
    this.metrics.snapshot(),

  flight:
    this.flight.snapshot(),

  context:
    this.current(),
}
```

## **21.1 `metrics`**

This is the same metric-registry shape used by:

```js
cluster.metrics().observability
```

It does not include the fixed cluster counters.

## **21.2 `flight`**

```js
{
  enabled,
  limit,
  size,
  sequence,
  recent,
}
```

## **21.3 `context`**

The value is the current `AsyncLocalStorage` store or:

```js
null
```

The cluster coordinator does not expose its own public:

```txt
runWithContext()
```

method.

Applications can supply and operate an external `AsyncLocalStorage` instance through `options.observability.context`.

## **21.4 Context capture**

`RedisObservability.record()` adds the current context to every flight-record payload:

```js
{
  context: currentContext,
  ...recordPayload,
}
```

Context is captured when the record is created, not when diagnostics are later read.

---

# **22. Context-Aware Diagnostics Example**

```js
import { AsyncLocalStorage } from 'node:async_hooks';
import { createCluster } from 'rawnode-redis/cluster';

const context = new AsyncLocalStorage();

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,

    topologyRefreshIntervalMs: 0,

    observability: {
      context,
      historyLimit: 256,
    },
  },
);

cluster.on('error', (error) => {
  console.error('Redis Cluster error:', error);
});

try {
  await cluster.connect();

  await context.run(
    {
      requestId: 'request-42',
      operation: 'operator-refresh',
    },
    () => cluster.refreshTopology({
      reason: 'operator-check',
    }),
  );

  const recent =
    cluster.diagnostics().recent(5);

  console.dir(recent, {
    depth: 8,
  });
} finally {
  await cluster.close({
    drain: true,
  });
}
```

The successful explicit refresh creates a `cluster:topology` record whose `data.context` contains the active context object.

The cluster does not automatically redact context fields.

---

# **23. `prometheus()`**

## **23.1 Signature**

```js
prometheus(): string
```

## **23.2 Contract**

| Characteristic                                | Behavior                     |
| --------------------------------------------- | ---------------------------- |
| Classification                                | Public instance API          |
| Parameters                                    | None                         |
| Return                                        | Prometheus-style text string |
| Promise                                       | No                           |
| Redis request                                 | None                         |
| Starts HTTP server                            | No                           |
| Includes fixed cluster counters automatically | No                           |
| Mutates metrics                               | No                           |
| Stability                                     | Public operational API       |

The implementation is:

```js
prometheus() {
  return this._observability.prometheus();
}
```

`RedisObservability` passes its `RedisMetrics.snapshot()` to the formatter. 

---

# **24. Prometheus Formatting**

The current formatter emits:

## **24.1 Counter**

```txt
# TYPE <metric_name> counter
<metric_name>{<labels>} <value>
```

## **24.2 Gauge**

```txt
# TYPE <metric_name> gauge
<metric_name>{<labels>} <value>
```

## **24.3 Histogram**

```txt
# TYPE <metric_name> histogram
<metric_name>_bucket{le="<boundary>"} <cumulative_count>
...
<metric_name>_bucket{le="+Inf"} <total_count>
<metric_name>_sum <sum>
<metric_name>_count <count>
```

Histogram bucket counts are converted from the internal per-bucket representation into cumulative output. 

## **24.4 Label escaping**

Label values escape:

```txt
\
newline
"
```

## **24.5 Output terminator**

The formatter appends one final newline.

It does not emit:

```txt
# HELP
timestamps
OpenMetrics # EOF
```

## **24.6 No built-in HTTP endpoint**

`prometheus()` only returns text.

The application owns:

* HTTP routing.
* Authentication.
* TLS termination.
* Scrape authorization.
* Response caching.
* Monitoring-network exposure.

---

# **25. Prometheus Series Produced by the Cluster**

With the default prefix, possible cluster-created names include:

```txt
rawnode_redis_commands_total
rawnode_redis_command_errors_total
rawnode_redis_moved_total
rawnode_redis_ask_total
rawnode_redis_topology_refresh_total
rawnode_redis_topology_refresh_seconds
```

An illustrative excerpt after one successful topology refresh and one successful `PING` can resemble:

```txt
# TYPE rawnode_redis_topology_refresh_total counter
rawnode_redis_topology_refresh_total{outcome="success"} 1
# TYPE rawnode_redis_commands_total counter
rawnode_redis_commands_total{command="PING",outcome="resolved"} 1
# TYPE rawnode_redis_topology_refresh_seconds histogram
rawnode_redis_topology_refresh_seconds_bucket{le="0.0005"} 0
rawnode_redis_topology_refresh_seconds_bucket{le="0.001"} 0
rawnode_redis_topology_refresh_seconds_bucket{le="+Inf"} 1
rawnode_redis_topology_refresh_seconds_sum 0.012
rawnode_redis_topology_refresh_seconds_count 1
```

Actual values and bucket placement depend on runtime activity.

## **25.1 Disabled or empty registry**

When observability metrics are disabled or no series have been created, no sample lines are emitted.

The formatter still produces its terminating newline for a valid empty metric snapshot.

## **25.2 Series drops**

When the metric-series limit rejects a new series:

```js
cluster.metrics()
  .observability
  .droppedSeries
```

increases.

`prometheus()` does not expose `droppedSeries` as its own metric unless application code records such a series separately.

---

# **26. Operational Inspection Example**

## **Prerequisites**

* A reachable Redis Cluster.
* At least one valid startup endpoint.
* Application handling for cluster-level asynchronous errors.

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
    { host: '127.0.0.1', port: 7001 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,

    topologyRefreshIntervalMs: 0,
    topologyMaxAgeMs: 120_000,

    observability: {
      prefix: 'application_redis',
      maxSeries: 1_024,
      historyLimit: 256,
    },
  },
);

cluster.on('error', (error) => {
  console.error('Redis Cluster error:', error);
});

try {
  // No connection or server probe is performed.
  console.log(
    'Capabilities before connect:',
    cluster.capabilities(),
  );

  console.log(
    'Health before connect:',
    cluster.health(),
  );

  await cluster.connect();

  // Produces a successful routed-command metric.
  const ping = await cluster.sendCommand([
    'PING',
  ]);

  console.log('PING result:', ping);

  console.dir(cluster.metrics(), {
    depth: 8,
  });

  console.dir(cluster.snapshot(), {
    depth: 10,
  });

  console.dir(cluster.health(), {
    depth: 10,
  });

  console.log(cluster.prometheus());

  const diagnostics =
    cluster.diagnostics();

  console.dir(diagnostics.recent(10), {
    depth: 10,
  });
} finally {
  await cluster.close({
    drain: true,
  });
}
```

## **26.1 Return behavior**

| Call                         | Return                                                        |
| ---------------------------- | ------------------------------------------------------------- |
| `capabilities()`             | Coordinator capability object                                 |
| `health()` before connection | `not_ready` health object with `topologyAgeMs: Infinity`      |
| `sendCommand(['PING'])`      | Parsed Redis reply; exact Buffer/string form is delegated     |
| `metrics()`                  | Fixed counters, topology snapshot, and metric-series snapshot |
| `snapshot()`                 | Broad cluster operational snapshot                            |
| `prometheus()`               | Text string                                                   |
| `diagnostics().recent()`     | Newest-first flight-record array                              |

The successful `PING` updates the resolved-command metric but does not create a successful-command flight record.

---

# **27. Health and Metrics HTTP Example**

The cluster does not create an HTTP endpoint. The following example uses only the Node.js HTTP built-in to expose selected operational surfaces.

```js
import http from 'node:http';
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,

    observability: {
      prefix: 'application_redis',
    },
  },
);

cluster.on('error', (error) => {
  console.error('Redis Cluster error:', error);
});

await cluster.connect();

const server = http.createServer((request, response) => {
  if (request.url === '/live') {
    const health = cluster.health();
    const live = health.liveness === 'ok';

    response.writeHead(
      live ? 200 : 503,
      {
        'content-type':
          'application/json; charset=utf-8',
      },
    );

    response.end(
      JSON.stringify({
        liveness: health.liveness,
      }),
    );

    return;
  }

  if (request.url === '/ready') {
    const health = cluster.health();

    // Application policy: stale topology is not accepted as ready.
    const ready =
      health.readiness === 'ready' &&
      health.status === 'ok';

    response.writeHead(
      ready ? 200 : 503,
      {
        'content-type':
          'application/json; charset=utf-8',
      },
    );

    response.end(
      JSON.stringify({
        status: health.status,
        readiness: health.readiness,
        topologyAgeMs: health.topologyAgeMs,
        topologyComplete:
          health.topologyComplete,
      }),
    );

    return;
  }

  if (request.url === '/metrics') {
    response.writeHead(
      200,
      {
        'content-type':
          'text/plain; version=0.0.4; charset=utf-8',
      },
    );

    response.end(
      cluster.prometheus(),
    );

    return;
  }

  response.writeHead(404);
  response.end();
});

server.listen(9_100);

async function shutdown() {
  await new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });

  await cluster.close({
    drain: true,
  });
}

process.once('SIGTERM', () => {
  void shutdown().catch(console.error);
});
```

The readiness rule in this example is application policy. `RedisCluster` itself reports stale topology as:

```txt
status = degraded
readiness = ready
```

---

# **28. Errors and Failure Behavior**

These six inspection methods are synchronous.

They define no dedicated operational-inspection error code.

| API                        | Target-defined explicit error | Delegated failure possibility                                         |
| -------------------------- | ----------------------------- | --------------------------------------------------------------------- |
| `capabilities()`           | None                          | None under normal option access                                       |
| `metrics()`                | None                          | A mutated/custom topology or custom metric implementation could throw |
| `snapshot()`               | None                          | Registry client `health()` or delegated snapshots can throw           |
| `health()`                 | None                          | Registry client `health()` can throw                                  |
| `prometheus()`             | None                          | A custom metric snapshot or formatter input can throw                 |
| `diagnostics()`            | None                          | Custom injected metrics/flight components can alter behavior          |
| `diagnostics().recent()`   | None                          | Custom recorder behavior can differ                                   |
| `diagnostics().snapshot()` | None                          | Delegated component snapshot failure propagates synchronously         |
| `diagnostics().clear()`    | None                          | Delegated recorder failure propagates synchronously                   |

With the default supporting modules, these calls are in-memory and normally return without rejection.

Because they do not return Promises, a failure is a synchronous exception.

---

# **29. Concurrency and Consistency**

## **29.1 JavaScript-level snapshots**

The methods contain no `await`, so their own execution is synchronous.

However, the observed state can change immediately before or after the call due to:

* Command completion.
* Redirect handling.
* Topology refresh.
* Timer callbacks.
* Node connect or disconnect events.
* Shutdown.

## **29.2 No global snapshot lock**

`snapshot()` does not lock:

```txt
topology
registry
metrics
lifecycle state
```

into one immutable generation.

For example, a topology refresh can complete between two separate calls to:

```js
cluster.snapshot();
```

## **29.3 Metrics and diagnostics can diverge by design**

Fixed counters and metric-series counters have different increment points.

This is not necessarily a race.

For example:

```txt
fixed commands = attempts
commands_total = logical resolved calls
```

## **29.4 Diagnostic clear**

JavaScript execution of `clear()` is synchronous.

Records created after the clear continue in the emptied recorder using the existing sequence counter.

---

# **30. State Retention After Close**

`RedisCluster.close()` does not clear:

```txt
this.topology
this._metrics
this._observability
flight records
metric series
```

After awaited close:

* `snapshot().status` is `closed`.
* `snapshot().ready` is `false`.
* `snapshot().topology` can still describe the last accepted topology.
* `snapshot().registry.closed` is `true`.
* `snapshot().registry.size` is normally `0`.
* `metrics()` retains accumulated counters.
* `prometheus()` retains accumulated metric series.
* `diagnostics().recent()` retains prior flight records.
* `health().status` is `closed`.

This retention permits post-shutdown inspection of the coordinator’s final operational state.

---

# **31. Security and Data-Exposure Considerations**

## **31.1 Capabilities reveal configuration presence**

The capability object can reveal that:

* TLS-related configuration is present.
* Username or password-related configuration is present.
* A particular read policy is configured.

It does not expose the credential values directly.

## **31.2 Topology and registry snapshots expose endpoints**

Topology snapshots can include:

```txt
mapped endpoints
announced endpoints
node IDs
roles
health values
```

Registry snapshots expose endpoint IDs and node metadata.

Treat them as infrastructure data.

## **31.3 Flight records are not automatically redacted**

`cluster:command-error` records can retain:

```txt
command name
slot
route history
node endpoint identifiers
timestamps
error message
```

Topology records retain topology snapshots and possible SHARDS error messages.

## **31.4 Context is retained as supplied**

An application-supplied `AsyncLocalStorage` context is included in recorded flight data.

Do not place passwords, tokens, personal data, or full untrusted payloads in observability context unless that retention is intentional.

## **31.5 Prometheus labels**

The target’s own metrics use:

```txt
command name
outcome
```

as labels.

They do not include command keys or payloads.

Custom users of the shared metric registry can introduce other labels.

## **31.6 Endpoint protection**

Do not expose:

```txt
snapshot()
health().nodes
diagnostics()
```

through an unauthenticated public endpoint without reviewing the infrastructure information they contain.

---

# **32. Performance and Resource Characteristics**

## **32.1 Fixed coordinator counters**

The fixed `_metrics` object has constant field count and constant storage cost.

## **32.2 Metric-series registry**

The observability registry retains:

* Counter series.
* Gauge series.
* Histogram series.
* Labels.
* Histogram bucket counts.

The default series bound is:

```txt
4,096
```

## **32.3 Flight recorder**

The default ring retains at most:

```txt
512 records
```

New records overwrite the oldest after capacity is reached.

## **32.4 `metrics()` cost**

Its work includes:

* Copying nine numeric counters.
* Building a topology snapshot when present.
* Cloning all admitted metric-series entries.

Its cost grows with:

```txt
topology node count
metric-series count
histogram bucket count
```

## **32.5 `snapshot()` cost**

`snapshot()` performs:

* One capability-object allocation.
* One top-level topology snapshot.
* One registry snapshot.
* One nested `metrics()` call.
* A second topology snapshot inside `metrics()`.
* One health call for every instantiated registry client.

The duplicated topology snapshot can matter when snapshots are collected very frequently.

## **32.6 `health()` cost**

`health()` calculates topology age and invokes `registry.snapshot()`.

With the default registry, that invokes:

```js
client.health()
```

for every instantiated node client.

## **32.7 `prometheus()` cost**

Prometheus formatting:

* Iterates every metric series.
* Converts histogram bucket counts to cumulative values.
* Allocates output lines.
* Joins them into one string.

The module does not cache the formatted text.

## **32.8 `diagnostics().recent()` cost**

Recent-record retrieval is linear in the number of retained entries inspected, bounded by the configured flight-recorder limit.

## **32.9 No network overhead**

None of these inspection APIs sends Redis traffic.

> No benchmark result is established by this module. Measure topology-refresh cost, routed-command latency, redirect frequency, replica-read behavior, pipeline fan-out, node-connection pressure, allocations, and event-loop delay in the deployment environment.

---

# **33. Confirmed Limitations**

| Limitation                                                           | Source-grounded behavior                                                                      |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Capabilities are declarative                                         | They do not probe every Redis node                                                            |
| Feature flags can overstate server availability                      | `functions`, `streams`, `scripting`, `pubsub`, and `shardedPubSub` are always reported `true` |
| TLS flag is option truthiness                                        | It does not represent negotiated transport state                                              |
| ACL flag is option truthiness                                        | It does not prove successful authentication                                                   |
| RESP3 check is strict numeric equality                               | String `'3'` reports `resp3: false`                                                           |
| Read policy is reported raw                                          | Invalid or unrecognized configured values can still appear                                    |
| Fixed counters and metric series differ                              | Attempts and logical outcomes use different accounting                                        |
| No public metric reset                                               | Fixed and observability metrics remain for instance lifetime                                  |
| No Prometheus conversion of every fixed counter                      | Pipeline, scatter, and transient-retry counters are absent unless separately recorded         |
| Failed refresh duration is not observed                              | Only successful refreshes enter the duration histogram                                        |
| No cluster-level gauge is currently recorded                         | Gauge support exists in `RedisMetrics`, but the target does not set one                       |
| Metric series are bounded                                            | New series can be dropped after the configured limit                                          |
| `droppedSeries` is not exported as a Prometheus metric               | It remains in the metrics snapshot                                                            |
| Snapshot duplicates topology                                         | Top-level and metrics topology summaries are generated separately                             |
| Snapshot is not atomic                                               | Lifecycle, topology, registry, and metrics have no global lock                                |
| Registry snapshot is not topology inventory                          | It contains instantiated clients only                                                         |
| Registry metadata is not cloned                                      | Snapshot metadata should not be mutated                                                       |
| Health performs no Redis probe                                       | It uses local state only                                                                      |
| Top-level health ignores node failures                               | Registry health does not alter cluster status                                                 |
| Top-level health ignores completeness                                | A fresh incomplete topology can report `ok`                                                   |
| Health uses raw `ready`                                              | Refreshing clusters can report readiness `ready` while `isReady()` is false                   |
| Seed exhaustion has distinct health semantics                        | `isClosed()` can be true while health is `not_ready` with liveness `ok`                       |
| Pre-topology age is `Infinity`                                       | JSON serialization normally converts it to `null`                                             |
| Staleness uses wall-clock time                                       | Clock changes can affect reported topology age                                                |
| Invalid maximum-age values are not rejected                          | A `NaN` threshold can suppress degradation                                                    |
| Disabling periodic refresh retains a 90-second default age threshold | An explicit maximum age is needed to change it                                                |
| Flight recording is selective                                        | Successful commands, pipelines, and scatter operations are not recorded                       |
| Diagnostics do not aggregate node-client flight recorders            | Only cluster-level observability is exposed                                                   |
| Recent records are newest first                                      | They are not chronological oldest first                                                       |
| `recent(0)` returns retained records                                 | Zero falls back to current recorder size                                                      |
| Clear affects flight history only                                    | Metrics and the sequence counter remain                                                       |
| Diagnostic payloads are not deeply frozen                            | Nested data can be mutated by callers                                                         |
| No automatic redaction                                               | Endpoints, contexts, routes, and error messages can remain visible                            |
| Prometheus has no HTTP server                                        | Applications must expose the returned text                                                    |
| No `# HELP` or OpenMetrics EOF output                                | The formatter emits types and samples only                                                    |
| Empty Prometheus output retains a newline                            | No sample line is produced                                                                    |
| Observability survives cluster close                                 | Metrics and flight history remain inspectable                                                 |

---

# **34. Chapter Summary**

The operational inspection surface is organized into six layers:

```txt
capabilities()
  └─ what the coordinator reports it can orchestrate

metrics()
  ├─ fixed attempt and lifecycle counters
  ├─ current topology summary
  └─ labeled observability series

snapshot()
  ├─ lifecycle state
  ├─ capabilities
  ├─ topology
  ├─ instantiated node clients
  └─ metrics

health()
  ├─ liveness
  ├─ readiness
  ├─ topology freshness
  ├─ topology completeness
  └─ registry-node health details

diagnostics()
  ├─ bounded recent topology/error records
  ├─ metrics and context snapshot
  └─ history clearing

prometheus()
  └─ text formatting of labeled metric series
```

The defining rules are:

* All six public methods are synchronous and perform no Redis request.
* `capabilities()` reports coordinator and option state rather than negotiated server support.
* The fixed `commands` counter measures routed attempts.
* `commands_total{outcome="resolved"}` measures successful logical commands.
* Full topology refreshes produce counters, a duration histogram on success, and flight records.
* `snapshot()` includes both topology state and instantiated registry-client state.
* Registry size is not the number of nodes in the topology.
* `health()` bases its top-level status only on `_closed`, raw readiness, and topology age.
* Topology completeness and node-client failures are returned but do not alter top-level status.
* The default topology staleness threshold is three refresh intervals, or 90 seconds when that calculation is falsey.
* Diagnostics retain a bounded newest-first flight history.
* `diagnostics().clear()` clears only flight entries and preserves metrics and sequence numbering.
* Prometheus output includes only the `RedisMetrics` series, not every fixed coordinator counter.
* No HTTP metrics or health server is started by this module.
* Observability state remains available after cluster shutdown.
* Operational snapshots and diagnostic records can expose topology, endpoints, context, routes, and error information and should be protected accordingly.

Reply: “Begin Chapter 14” to continue.
