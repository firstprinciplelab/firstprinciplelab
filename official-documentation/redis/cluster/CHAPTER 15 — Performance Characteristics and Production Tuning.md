# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**

## **CHAPTER 15 — Performance Characteristics and Production Tuning**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`
> Supporting current modules: `src/redis/topology/ClusterTopology.js`, `src/redis/topology/ClusterNodeRegistry.js`, `src/redis/topology/Endpoint.js`, `src/redis/utils/crc16.js`, `src/redis/utils/keyspec.js`, `src/redis/commands/metadata.js`, `src/redis/commands/methods.js`, `src/redis/client.js`, `src/redis/core/connection.js`, `src/redis/core/encoders.js`, `src/redis/core/parser.js`, `src/redis/utils/queue.js`, `src/redis/dispatch/WireReplyQueue.js`, `src/redis/core/pubsub.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/observability/RedisMetrics.js`, `src/redis/observability/FlightRecorder.js`, `package.json`
> Source status: Current source verified for this chapter.  

# **1. Performance Scope**

`RedisCluster` is a routing and coordination layer. Its local work for an ordinary keyed command consists primarily of:

1. Command-name and metadata classification.
2. Redis key extraction.
3. CRC16 slot calculation.
4. Slot-route lookup.
5. Master or replica selection.
6. Registry lookup for the selected endpoint.
7. Delegation to that endpoint’s standalone `RawNodeRedis` client.
8. Redirect or transient-retry processing when required.

```txt
Application command
        │
        ▼
Command metadata and key extraction
        │
        ▼
CRC16 slot calculation
        │
        ▼
16,384-entry topology route lookup
        │
        ▼
Master or replica selection
        │
        ▼
Endpoint registry lookup
        │
        ▼
Standalone node client
        │
        ├─ command encoding
        ├─ pending-reply queue
        ├─ write batching
        ├─ socket backpressure
        ├─ RESP parsing
        └─ Promise settlement
```

The coordinator adds routing and recovery behavior, but network latency, Redis command execution, server load, replication, transport backpressure, and topology stability remain major determinants of end-to-end performance.

> No benchmark result is established by this module. Measure topology-refresh cost, routed-command latency, redirect frequency, replica-read behavior, pipeline fan-out, node-connection pressure, allocations, and event-loop delay in the deployment environment.

---

# **2. Performance Variables Used in This Chapter**

| Symbol | Meaning                                                               |
| ------ | --------------------------------------------------------------------- |
| `S`    | Number of configured startup nodes                                    |
| `A`    | Number of arguments in one Redis command                              |
| `B`    | Number of bytes hashed for one routing key                            |
| `K`    | Number of Redis keys extracted from one command                       |
| `N`    | Number of nodes in the current topology                               |
| `R`    | Number of replicas referenced by one slot route                       |
| `C`    | Number of commands in one cluster pipeline                            |
| `G`    | Number of endpoint groups produced by a pipeline or scatter operation |
| `M`    | Number of currently instantiated registry clients                     |
| `P`    | Number of Pub/Sub channel names being placed                          |
| `Q`    | Number of pending command tickets on one node client                  |
| `H`    | Number of admitted observability metric series                        |

These variables describe local coordinator work only. Redis processing time and network behavior are external.

---

# **3. Complexity Summary**

| Operation                       | Source-visible local work                                            | Allocation characteristics                                                                    |
| ------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Construction                    | Linear in `S`, plus fixed 16,384-slot compatibility allocation       | Startup-node copies, options, managers, registry Maps, observability objects                  |
| Key slot calculation            | Linear in key bytes `B`                                              | String keys require UTF-8 Buffer creation; Buffer and byte-view inputs can use existing bytes |
| Multi-key slot validation       | Linear in the combined bytes of the validated keys                   | Key-index and key arrays can be created                                                       |
| Slotted master selection        | One route-array lookup and one node-Map lookup                       | No master-list scan                                                                           |
| Replica selection               | Route lookup plus mapping/filtering of `R` replica IDs               | Allocates an eligible-replica array                                                           |
| Slotless command selection      | Filters all topology nodes to build a master array                   | Linear in `N`, with a new array                                                               |
| Existing registry-client lookup | Endpoint normalization plus one client-Map lookup                    | Endpoint objects and identifier strings can be allocated                                      |
| New registry-client acquisition | Client construction and connection bootstrap                         | Creates a standalone client and its owned resources                                           |
| Full topology parse             | Processes reply nodes/ranges and assigns covered slots               | New 16,384-entry slot array, node Map, per-slot routes                                        |
| Compatibility rebuild           | Visits all 16,384 slots                                              | Also creates a 16,384-entry index array                                                       |
| Immediate `MOVED` patch         | Copies the topology slot array and node Map                          | New 16,384-entry slot array and new Map                                                       |
| Routed command                  | One or more route/send attempts                                      | Route-history array and one record per attempted send                                         |
| Cluster pipeline                | Linear routing over `C`, then `G` endpoint pipelines                 | Group Maps/arrays, result array, delegated ticket and encoding allocation                     |
| `scatter()`                     | One slot calculation and selection per key                           | Group Map, group key arrays, group index arrays                                               |
| `mgetAcrossSlots()`             | Scatter work plus `G` concurrent commands and ordered reconstruction | Output array of input length                                                                  |
| `forEachNode()`                 | Sequential iteration through selected topology nodes                 | Result array; can create missing node clients                                                 |
| Sharded subscription setup      | One slot calculation and node selection per channel                  | Group Map and delegated handles                                                               |
| `metrics()`                     | Copies counters, topology snapshot, and every metric series          | Proportional to `N`, `H`, and histogram bucket counts                                         |
| `snapshot()`                    | Capabilities, topology, registry health, and metrics snapshots       | Includes two independently generated topology snapshots                                       |
| `health()`                      | Topology-age calculation plus registry snapshot                      | Calls delegated health for all `M` instantiated clients                                       |
| `prometheus()`                  | Metric snapshot plus text formatting                                 | Proportional to series and histogram buckets                                                  |

---

# **4. Construction-Time Cost and Retained State**

The constructor performs no eager all-node connection fan-out. It does, however, establish a significant amount of coordinator-side state.

## **4.1 Fixed coordinator allocations**

A successful constructor creates:

* A normalized startup-node array.
* A copied effective options object.
* A `ClusterNodeRegistry` with two Maps.
* One 16,384-entry compatibility `slots` array.
* One cluster observability instance.
* One fixed cluster metrics object.
* `ScriptManager`.
* `StreamManager`.
* `FunctionManager`.
* `RedisPrimitives`.
* `EnterpriseStreams`.
* Registry event-forwarding listeners.
* An optional auto-connect microtask.

The compatibility slot array exists before topology discovery:

```js
this.slots =
  new Array(16_384).fill(null);
```

It remains allocated for the cluster instance’s lifetime and is not cleared during shutdown.

## **4.2 Manager construction**

Cluster-level managers are created immediately even when an application does not use them.

Most manager network work is deferred, but each manager can retain:

* Configuration.
* Maps and Sets.
* Metrics.
* Registered script or Function definitions.
* Consumer state.
* Primitive definitions.

`RedisPrimitives` registers its built-in Lua definitions into the cluster-level `ScriptManager` during construction.

## **4.3 Auto-connect microtask**

When enabled, automatic connection is scheduled through:

```js
queueMicrotask(...)
```

The constructor itself does not synchronously perform seed I/O.

For startup paths that need deterministic listener registration and explicit timing, use:

```js
{
  autoConnect: false,
  lazyConnect: true,
}
```

and call `connect()` after initialization.

---

# **5. Topology Memory Model**

A ready cluster normally retains at least two separate 16,384-entry arrays:

```txt
cluster.slots
  compatibility client pointers

cluster.topology.slots
  canonical slot-route records
```

They contain different data and serve different purposes.

## **5.1 Per-slot route objects**

Both current topology parsers assign a frozen route object for each covered slot:

```js
{
  master,
  replicas,
  start,
  end,
}
```

For each slot assignment, the parser also creates and freezes a copy of the relevant replica-ID array.

For a complete topology, this means the parser produces:

* One 16,384-entry route array.
* Up to 16,384 route objects.
* Up to 16,384 copied replica-ID arrays.
* One topology node Map.
* Topology-node records.
* Parser diagnostic records when applicable.

The implementation does not share one route object across every slot in the same announced range.

## **5.2 Peak allocation during refresh**

A refresh builds a complete incoming topology before replacing the current topology.

During that period, both can coexist:

```txt
existing topology
incoming topology
compatibility slot array
temporary full-rebuild index array
topology snapshots
```

Garbage collection of the replaced topology is controlled by the JavaScript runtime and occurs only after no references remain.

## **5.3 Topology snapshots do not clone the route table**

`ClusterTopology.snapshot()` copies node summaries and diagnostics but does not include all 16,384 route entries.

Its cost scales mainly with topology node count rather than slot count.

---

# **6. Lazy Node-Client Creation**

`ClusterNodeRegistry` creates standalone clients on demand.

```txt
Topology describes node
        │
        ▼
Command, role, subscription,
or node iteration requests it
        │
        ▼
registry.get(node)
        │
        ├─ existing open client ─► reuse
        └─ no reusable client ───► create and connect
```

## **6.1 One registry client per endpoint identity**

Registry clients are keyed by normalized endpoint identity.

Repeated access to the same open endpoint reuses one client.

A successful topology refresh does not eagerly connect every discovered node.

## **6.2 Operations that can expand the registry**

Registry size can grow when the application:

* Routes commands to previously unused masters.
* Enables replica reads and selects new replicas.
* Receives redirects to new endpoints.
* Calls `forEachNode()`.
* Deploys scripts or Functions across nodes.
* Creates sharded subscriptions spanning several masters.
* Acquires roles on different masters.

## **6.3 Refresh does not prune clients**

Replacing topology does not remove registry clients whose endpoints are absent from the new topology.

Topology churn can therefore leave old clients retained until:

* A separate registry removal path is used internally.
* Cluster shutdown closes the registry.

Monitor:

```js
cluster.snapshot().registry.size
```

at an operational cadence rather than assuming registry size equals current topology size.

## **6.4 Endpoint mapping and client multiplication**

Endpoint mapping runs while topology nodes are parsed and again when the registry normalizes a requested node.

A mapper that is not deterministic and idempotent can map the same logical node to different endpoint identities, creating unnecessary registry clients.

Keep `mapEndpoint`:

* Synchronous.
* Deterministic.
* Idempotent.
* Free of blocking I/O.
* Cheap enough for topology parsing and node acquisition.

---

# **7. Per-Node Resource Multiplication**

Every registry-owned node client is a full standalone `RawNodeRedis` instance.

A newly instantiated node client owns or constructs:

* One main `RedisConnection`.
* One RESP parser.
* One pending-reply queue.
* One protocol demultiplexer.
* Script, Stream, Function, Primitive, and Enterprise Stream managers.
* One `PubSubManager`.
* One observability instance.
* Empty role-pool state.
* Optional feature state derived from forwarded options.

The registry forces:

```js
publisher: {
  enabled: false,
}
```

so cluster node clients do not create the standalone client’s optional dedicated publisher connection.

## **7.1 Socket-count model**

For `M` instantiated node clients, the potential connection count is:

```txt
M base command connections

+ subscriber connections created by
  each selected node client's PubSubManager

+ duplicate role-pool resources created for
  transaction / blocking / monitor / topology roles
```

The exact count is workload-dependent.

## **7.2 Default role-pool potential**

Role pools are created lazily and default to `min: 0`, so the following resources are not preallocated.

When created and saturated, each endpoint can have default maxima of:

| Role          | Default maximum duplicate clients per endpoint |
| ------------- | ---------------------------------------------: |
| `blocking`    |                                           `16` |
| `transaction` |                                            `8` |
| `monitor`     |                                            `2` |
| `topology`    |                                            `2` |

If all four pools are created and fully occupied, the source-defined defaults permit up to 28 role resources for that endpoint, in addition to its base command client and Pub/Sub connections.

This is a capacity ceiling, not an eager allocation.

## **7.3 Per-node observability**

Each default node client constructs its own observability components.

Therefore, metric-series and flight-recorder capacity can multiply by the number of instantiated node clients.

The cluster-level diagnostics object does not aggregate every node client’s flight recorder.

---

# **8. Startup Performance**

Startup seeds are tried sequentially:

```txt
seed 0
  ├─ client connection
  └─ topology discovery
       │
       ├─ success ─► ready
       └─ failure ─► seed 1
```

## **8.1 Ordering matters**

Startup latency includes the time consumed by every failed seed preceding the successful one.

Place endpoints expected to be reachable near the beginning of `startupNodes`, while still supplying enough alternatives for resilience.

## **8.2 One active connection operation**

Concurrent `connect()` calls share `_connectPromise`.

This avoids duplicate sequential seed loops during ordinary connection startup.

## **8.3 Delegated connection timing**

Per-seed connection behavior is delegated to the registry-created standalone client.

Top-level connection options such as:

```txt
connectTimeout
autoReconnect
retryStrategy
maxReconnectAttempts
```

are forwarded to registry node clients after cluster-specific options are stripped.

They must be configured at the top level, not inside `options.cluster`.

---

# **9. Topology Refresh Cost**

A successful full refresh can involve:

1. Coordinator-client selection.
2. One `CLUSTER SHARDS` command.
3. A possible `CLUSTER SLOTS` fallback.
4. Reply parsing.
5. Allocation of a new topology.
6. Full compatibility-slot rebuilding.
7. Script loaded-state invalidation.
8. Function loaded-state invalidation.
9. Metric updates.
10. Multiple topology snapshots.
11. Synchronous event delivery.

## **9.1 SHARDS fallback cost**

With the default:

```js
preferClusterShards: true
```

the coordinator first attempts:

```txt
CLUSTER SHARDS
```

If any SHARDS-path error occurs, it attempts:

```txt
CLUSTER SLOTS
```

A deployment that consistently rejects or cannot parse `CLUSTER SHARDS` pays for both command paths on every refresh.

When external Redis deployment behavior is known to require SLOTS-only discovery, setting:

```js
preferClusterShards: false
```

removes the failed SHARDS attempt.

## **9.2 Full compatibility rebuild**

After installing a topology, the coordinator executes:

```js
Array.from(
  {
    length: 16_384,
  },
  (_, index) => index,
);
```

and visits every slot.

This allocates a temporary 16,384-entry index array in addition to performing 16,384 route, node, registry, and assignment operations.

## **9.3 Snapshot allocation during refresh**

The successful refresh path generates a topology snapshot for:

* The cluster flight record.
* The synchronous `topology` event.

During initial startup, the later `ready` event creates another snapshot.

Disabling flight recording reduces retained diagnostics, but the current refresh code still evaluates the snapshot passed to `record()` before the recorder decides whether to retain it.

## **9.4 Manager invalidation**

A successful full refresh calls:

```js
scripts.markUnloaded();
functions.invalidate();
```

The current script invalidation walks every registered script and clears its loaded-scope state.

Function invalidation clears its loaded-state Map.

Frequent topology refreshes can therefore create manager-side work proportional to registered script state.

---

# **10. Refresh Frequency Tuning**

The built-in interval is:

```txt
30,000 ms
```

A lower value can reduce the time that stale routes remain installed, but increases:

* Redis topology commands.
* Parser work.
* 16,384-slot topology allocation.
* Compatibility rebuild work.
* Manager invalidation.
* Snapshot allocation.
* Metrics and event traffic.

A higher value reduces routine refresh work but can increase:

* Topology age.
* Redirect frequency after changes.
* The duration before newly announced nodes are learned.
* The chance that `health()` reports degraded topology age.

## **10.1 Disabling periodic refresh**

```js
{
  topologyRefreshIntervalMs: 0,
}
```

disables the interval.

It does not disable:

* Startup discovery.
* Explicit refreshes.
* Background refresh after `MOVED`.
* Refresh attempts after permitted `READONLY` or `CLUSTERDOWN` errors.

When the interval is disabled and `topologyMaxAgeMs` is not set, the current health logic still uses a 90-second fallback threshold.

## **10.2 Timer behavior**

The periodic interval is unreferenced:

```js
this._refreshTimer.unref?.();
```

It does not, by itself, keep the Node.js process running.

## **10.3 Forced refreshes**

Normal concurrent refresh calls share `_refreshPromise`.

A call with:

```js
{
  force: true,
}
```

bypasses this deduplication and can overlap another refresh.

Forced overlap can duplicate:

* Redis topology commands.
* Topology arrays and route objects.
* Compatibility rebuilds.
* Manager invalidations.
* Metrics.
* Event delivery.

Do not put forced refreshes on an ordinary request hot path.

---

# **11. Immediate `MOVED` Cost**

A `MOVED` response triggers an immediate one-slot correction, but the supporting topology implementation does not mutate one slot in place.

`ClusterTopology.withMoved()` performs:

```js
const slots =
  this.slots.slice();

const nodes =
  new Map(this.nodes);
```

It then replaces one slot and constructs a new topology.

## **11.1 Local complexity**

An immediate `MOVED` patch therefore includes:

* A 16,384-entry slot-array copy.
* A full topology node-Map copy.
* One new route object.
* One topology object.
* One compatibility-slot update.
* Script invalidation.
* Function invalidation.
* A synchronous `topology:moved` event.

It is not a constant-allocation one-entry mutation.

## **11.2 Background refresh**

Every parsed `MOVED` schedules a refresh microtask.

Normal refresh-promise deduplication can cause several queued MOVED refresh calls to share active work, but each MOVED still performs its immediate topology copy and local invalidation first.

## **11.3 Production signal**

A high `moved` counter is both:

* A routing-correctness signal.
* A local allocation and command-retry signal.

Monitor:

```js
cluster.metrics().moved
```

alongside topology-refresh duration and command latency.

---

# **12. `ASK` Cost**

An `ASK` retry adds work that an ordinary attempt does not require:

1. Forced endpoint acquisition.
2. Transaction-role lease acquisition.
3. `ASKING`.
4. Awaited `ASKING` reply.
5. Original command on the same leased client.
6. Lease release or destruction.

```txt
ASK error
   │
   ▼
transaction-role pool
   │
   ▼
ASKING
   │ await
   ▼
original command
   │
   ▼
release lease
```

Under role-pool pressure, ASK recovery can also include:

* Pool waiting.
* Duplicate-client creation.
* Connection bootstrap.
* Pool acquisition timeout.

Size the transaction-role pool with both normal transactions and possible ASK activity in mind.

---

# **13. Routed-Command Hot Path**

Each logical routed command creates local state even when it succeeds on the first attempt:

```js
const history = [];
```

After client acquisition it appends:

```js
{
  attempt,
  slot,
  node,
  ask,
  at,
}
```

The route-history array is discarded after success but is attached to selected terminal errors.

## **13.1 Per-command local work**

A normal keyed attempt performs:

* Command-name conversion and uppercasing.
* Metadata object creation and freezing.
* Key-index extraction.
* Key-array creation.
* Slot hashing.
* Route lookup.
* Endpoint normalization and identifier construction.
* Registry lookup.
* Route-history object creation.
* Metrics updates.
* Delegated command encoding and dispatch.

## **13.2 No slot cache**

The coordinator does not cache calculated slots by key.

The same key is hashed again on every independently routed call.

Applications with hot keys should measure this local hashing and encoding cost rather than assume that prior routing is reused.

## **13.3 Explicit routing does not skip hashing**

Supplying:

```js
{
  routeBy: key,
}
```

bypasses automatic command-key extraction, but it still calls:

```js
calculateSlot(key);
```

It avoids keyspec work; it does not accept a precomputed numeric slot.

---

# **14. Key Representation and Routing Cost**

The CRC16 implementation uses a precomputed 256-entry table and processes the selected key or hash-tag bytes linearly.

## **14.1 String keys**

A string key is converted with:

```js
Buffer.from(key, 'utf8');
```

for slot calculation.

The standalone node encoder later converts that string command argument into a Buffer again.

For a normal string-key command, routing and encoding therefore perform separate UTF-8 conversions.

## **14.2 Buffer keys**

A Buffer key is used directly by slot calculation.

The current command encoder also retains a supplied Buffer as the command argument payload rather than copying it.

This can avoid key-payload conversion, but it does not make the complete command path allocation-free. Headers, route history, command tickets, Promises, and queue nodes still exist.

## **14.3 Typed arrays and ArrayBuffers**

The slot calculator and encoder can create Buffer views over typed-array storage.

Applications must preserve the backing data unchanged while the command is being encoded and submitted.

## **14.4 Hash tags**

A valid non-empty hash tag narrows CRC16 work to the bytes inside the first valid `{...}` pair.

Hash tags can also reduce pipeline endpoint fan-out by co-locating related keys.

The tradeoff is concentration: all keys sharing one tag use one Redis Cluster slot.

---

# **15. Node-Selection Cost**

## **15.1 Slotted master commands**

After slot calculation, a master-routed command performs:

* One fixed-array route lookup.
* One topology node-Map lookup.

This avoids scanning the complete topology.

## **15.2 Replica-oriented reads**

Replica selection constructs a new array:

```js
route.replicas
  .map(...)
  .filter(...);
```

The work scales with `R`, the number of replica IDs for that route.

The selector excludes only replicas whose exact topology health is:

```txt
fail
```

It does not query live client health or latency before selection.

## **15.3 Slotless commands**

A slotless command calls:

```js
topology.masters();
```

The current implementation builds a new array by filtering all topology nodes.

Frequently executed keyless commands therefore perform work proportional to `N`.

Examples include current keyspec treatment of commands such as:

```txt
PING
INFO
PUBLISH
FUNCTION LOAD
CLUSTER commands
```

## **15.4 Coordinator operations**

Regular Pub/Sub and topology refresh also call `topology.masters()` through coordinator-client selection.

They share the same `_roundRobin` cursor used by slotless commands and replica selection.

---

# **16. Read-Policy Performance Tradeoffs**

| Policy choice           | Local behavior                                           | Resource implication                         |
| ----------------------- | -------------------------------------------------------- | -------------------------------------------- |
| `master`                | Avoids replica-list mapping/filtering                    | Uses master clients only for normal commands |
| Replica-oriented policy | Builds eligible-replica array and chooses by round-robin | Can instantiate and retain replica clients   |
| `nearest-replica`       | Same round-robin branch as other replica policies        | No latency measurement                       |
| `latency-aware`         | Same round-robin branch as other replica policies        | No latency measurement                       |

## **16.1 Pipeline grouping effect**

Read policy is evaluated independently for every pipeline command.

With multiple eligible replicas, repeated reads for the same slot can rotate across replicas and produce several endpoint groups:

```txt
GET key A ─► replica 1
GET key A ─► replica 2
GET key A ─► replica 1
```

This distributes read placement but can reduce batching density by increasing `G`.

Master-only reads can produce fewer endpoint groups when the same master owns all relevant routes.

## **16.2 Connection-count effect**

Selecting a previously unused replica causes the registry to create and connect its standalone client.

Replica-oriented policies can therefore increase:

* Base node-client connections.
* Per-node pending queues.
* Per-node observability state.
* Potential role and Pub/Sub resources if those clients are used later.

## **16.3 Redis consistency**

⚠️ Replica freshness and replication lag are external Redis behavior.

Do not select a replica policy solely for local throughput without measuring application consistency requirements.

---

# **17. Registry Lookup and Reuse**

The registry’s normal reusable path is:

```txt
normalize endpoint
      │
      ▼
construct endpoint identity
      │
      ▼
Map lookup
      │
      ├─ open client ─► return
      └─ absent/closed ─► create and connect
```

## **17.1 Reuse advantage**

Once a node client is connected, later commands avoid:

* New client construction.
* New socket creation.
* Bootstrap commands.
* New parser and pending-queue creation.

## **17.2 First-use latency**

The first command routed to a previously unused node includes node-client connection latency before the Redis application command can be sent.

This can occur when:

* A replica is selected for the first time.
* A new topology master becomes active.
* A redirect introduces a new endpoint.
* `forEachNode()` reaches an uninstantiated node.

## **17.3 Warm-up tradeoff**

The coordinator exposes no dedicated eager-connect-all-nodes API.

`forEachNode()` can instantiate selected nodes, but it:

* Executes sequentially.
* Alters registry size and socket count.
* Can perform more work than an application otherwise needs.

Use deliberate warm-up only when the first-use latency tradeoff has been measured.

---

# **18. Delegated Command Encoding**

The default standalone node client uses the canonical RESP encoder through the compatibility re-export.

## **18.1 Scatter/gather command parts**

For a command with `A` arguments, `encodeCommandParts()` creates a Buffer-part array with effective length:

```txt
1 + 3A
```

The parts include:

* One array header.
* One bulk-length header per argument.
* One argument Buffer per argument.
* One shared CRLF Buffer per argument.

## **18.2 Header caches**

The current encoder maintains module-level caches for:

* Array headers through 256 arguments.
* Bulk headers through 1,024 bytes.
* A bounded direct-mapped cache for larger common bulk sizes.

These caches are shared across node clients because they live at module scope.

## **18.3 Argument copying**

| Argument type                         | Current encoder behavior                      |
| ------------------------------------- | --------------------------------------------- |
| Buffer                                | Reused                                        |
| String                                | UTF-8 Buffer allocated                        |
| Number / BigInt                       | Converted to string, then Buffer allocated    |
| Boolean                               | Shared static Buffer                          |
| `null`                                | Shared static Buffer under default policy     |
| Typed-array view                      | Buffer view over backing memory               |
| Unsupported object in non-strict mode | `String(value)` followed by Buffer allocation |

## **18.4 Current encoder limits**

The default node-client command path calls the encoder without per-call encoder options.

The current canonical defaults include:

| Limit                         |     Default |
| ----------------------------- | ----------: |
| Maximum command arguments     | `1,000,000` |
| Maximum pipeline commands     | `1,000,000` |
| Maximum bulk argument bytes   |   `512 MiB` |
| Maximum encoded command bytes |     `1 GiB` |

These are safety ceilings, not recommended batch sizes.

The cluster coordinator does not expose an encoder-specific chunking or batch-size option.

---

# **19. Delegated Write Batching**

Each registry client owns an independent `RedisConnection` write batch.

The current connection:

* Queues encoded command envelopes.
* Schedules a flush with `process.nextTick()` when below the immediate-flush threshold.
* Uses `socket.cork()` and `socket.uncork()` during a flush.
* Writes Buffer parts individually.
* Stops when socket backpressure is reported.
* Continues after the socket `drain` event.
* Limits one flush pass by `flushBudgetParts`.

## **19.1 Current per-node defaults**

| Option               |  Default |
| -------------------- | -------: |
| `batchThreshold`     | `16 KiB` |
| `maxWriteBatchBytes` | `64 MiB` |
| `maxWriteBatchParts` | `65,536` |
| `flushBudgetParts`   |  `8,192` |

These values apply independently to each instantiated node client.

## **19.2 `batchThreshold`**

When accumulated batch bytes reach the threshold, the connection flushes immediately.

Below the threshold, one `process.nextTick()` flush is scheduled.

A larger threshold can allow more same-turn coalescing, but can also increase temporary batch size.

A smaller threshold causes more immediate flushes.

## **19.3 `flushBudgetParts`**

One flush invocation writes at most the configured number of parts before scheduling another next-tick continuation.

Increasing the budget can do more work per event-loop turn.

Reducing it yields more frequently but requires more scheduling cycles for a large batch.

## **19.4 Per-endpoint independence**

Cluster commands sent to different endpoints use different write batches and sockets.

One heavily loaded node can experience backpressure while another node continues flushing.

---

# **20. Pending Commands and Memory Pressure**

Each default node client owns one `WireReplyQueue`.

Its underlying `FastQueue` provides constant-time push and shift operations using a linked list.

The queue enables node reuse with a free-node pool capped at:

```txt
4,096 queue nodes
```

The node pool is not preallocated; it grows from previously released queue nodes.

## **20.1 No hard ready-state pending limit**

`WireReplyQueue` does not configure a `maxLength`.

Its pending queue is therefore unbounded by that queue implementation.

The following do not constitute a hard ready-state pending-command cap:

```txt
maxOfflineQueue
maxOfflineQueueBytes
health.maxPendingCommands
FastQueue node-pool size
```

`maxOfflineQueue` applies to connection envelopes admitted while the node connection is not ready.

Online pending replies can grow according to application concurrency and pipeline size.

## **20.2 Cluster-wide multiplication**

If `M` node clients are active, each has an independent pending queue.

Aggregate in-flight work is approximately the sum of pending tickets across those clients.

`RedisCluster` does not enforce one cluster-wide in-flight limit.

## **20.3 Tombstone scanning**

After processing each normal reply, the current default node client calls a tombstone-pressure check.

That check traverses the current pending queue to calculate tombstone statistics.

Large `Q` therefore increases per-reply local CPU work, even when push and shift themselves remain constant-time.

Very large pipeline groups or unrestricted application concurrency can make this queue scan a significant hot-path cost.

> **Production guidance**
>
> Bound application concurrency and benchmark pipeline chunk sizes. Do not treat the encoder’s one-million-command ceiling as an operational batch-size recommendation.

---

# **21. Offline Queue Tuning**

Each node connection has its own offline queue.

Current defaults are:

| Option                 |           Default |
| ---------------------- | ----------------: |
| `maxOfflineQueue`      | `1,000` envelopes |
| `maxOfflineQueueBytes` |          `64 MiB` |
| `offlineQueueStrategy` |         `'error'` |
| `failFastWhenOffline`  |           `false` |

## **21.1 Aggregate capacity**

With `M` instantiated clients, the configured offline capacity can exist independently on every node client.

A nominal per-node 64 MiB bound can therefore permit substantially more aggregate queued bytes across the cluster.

## **21.2 Strategies**

| Strategy        | Behavior under limit pressure                                     |
| --------------- | ----------------------------------------------------------------- |
| `'error'`       | Rejects the incoming envelope and emits the connection error path |
| `'drop-oldest'` | Removes old queued envelopes until the new one fits when possible |
| `'drop-newest'` | Rejects the incoming envelope                                     |

## **21.3 Throughput versus memory**

Larger offline queues can absorb longer reconnect periods, but retain:

* Encoded Buffer parts.
* Command envelopes.
* Command tickets.
* Promises.
* Argument previews.
* Application closures reachable from pending operations.

Smaller bounds fail earlier and use less retained memory.

---

# **22. Parser Performance and Reply Retention**

Every node client owns a RESP parser.

The current parser:

* Stores incoming socket chunks without using `Buffer.concat()` on every ingest.
* Rolls back parser position when a complete reply has not arrived.
* Returns a Buffer subarray for a contiguous bulk string by default.
* Allocates and copies when one bulk string spans chunks.
* Can optionally copy small contiguous bulk strings.

## **22.1 Default Buffer results**

The default parser uses:

```js
returnBuffers: true
```

This avoids immediate UTF-8 conversion for bulk strings.

Setting:

```js
parserOptions: {
  returnBuffers: false,
}
```

adds string decoding and string allocation for bulk replies.

## **22.2 Subarray retention tradeoff**

For a contiguous bulk result, the default parser returns a view into the underlying socket chunk.

A small long-lived reply can therefore retain the larger backing Buffer.

The parser option:

```js
parserOptions: {
  copyBulkStringsBelowBytes: <threshold>,
}
```

copies small bulk replies up to the threshold.

| Setting            | Tradeoff                                                                    |
| ------------------ | --------------------------------------------------------------------------- |
| `0`                | Fastest view path; can retain larger backing chunks                         |
| Positive threshold | More copying and allocation; can reduce long-lived backing-buffer retention |

Measure this option against actual result lifetimes.

## **22.3 Per-node parser limits**

Parser buffers and limits are independent for every registry client.

Large replies arriving concurrently from several nodes can multiply total parser memory.

---

# **23. Cluster Pipeline Performance**

The direct cluster pipeline performs two stages:

```txt
Stage 1
  route and group every command

Stage 2
  run one standalone pipeline per selected endpoint
```

## **23.1 Coordinator allocation**

For `C` commands, the cluster allocates:

* One endpoint-group Map.
* One command array per endpoint group.
* One index array per endpoint group.
* One result array of length `C`.

Each command is classified, key-extracted, slot-calculated, and node-selected before endpoint execution begins.

## **23.2 Endpoint fan-out**

The `G` endpoint groups run concurrently through `Promise.all()`.

Maximum useful fan-out depends on:

* Number of selected masters and replicas.
* Registry connection state.
* Redis node capacity.
* Network capacity.
* Event-loop load.

The coordinator provides no pipeline-group concurrency limit.

## **23.3 Delegated pipeline allocation**

Each standalone endpoint pipeline:

* Validates every command.
* Encodes every command.
* Flattens encoded Buffer parts.
* Creates one command ticket per command.
* Adds all tickets to the node pending queue when committed.
* Resolves a group-level `Promise.all()` result.

A very large cluster pipeline can therefore create substantial simultaneous allocation at both cluster and node-client layers.

## **23.4 No aggregate encoded-byte limit**

The current pipeline encoder limits:

* Number of pipeline commands.
* Arguments per command.
* Bytes per bulk argument.
* Bytes per individual command.

It does not establish a lower production-oriented total pipeline-byte target.

Chunk application pipelines according to measured:

* Allocation rate.
* Pending depth.
* Event-loop delay.
* Reply size.
* Node fan-out.
* Failure-recovery requirements.

## **23.5 Failure tradeoff**

Cluster pipeline items bypass the cluster routed-command retry loop.

This avoids per-item redirect-loop overhead, but also means a stale route can reject the node group without item-level MOVED or ASK replay.

Pipeline use trades some routing resilience for endpoint batching.

## **23.6 Result reconstruction**

The final ordered reconstruction performs one assignment per returned item:

```js
results[
  group.indexes[i]
] = replies[i];
```

The coordinator preserves input order without sorting.

---

# **24. Direct Pipeline Versus Builder**

Generated ordinary command methods are installed once at module load.

They do not use a per-call command Proxy.

The cluster pipeline builder creates:

* One mutable command array.
* One target object.
* One Proxy.

Dynamic property access produces command-capture functions.

## **24.1 Direct mode**

Use direct mode when commands are already available as arrays:

```js
await cluster.pipeline([
  ['SET', 'account:{42}:a', '1'],
  ['GET', 'account:{42}:a'],
]);
```

This avoids the builder’s dynamic property-capture path.

## **24.2 Builder mode**

Builder mode is useful when constructing a batch fluently:

```js
const pipeline =
  await cluster.pipeline();

pipeline
  .set('account:{42}:a', '1')
  .get('account:{42}:a');

const replies =
  await pipeline.exec();
```

`exec()` drains the current builder queue with `splice(0)`, allowing the array storage to be reused by later builder calls.

The performance difference between direct and builder construction is not benchmarked by this module.

---

# **25. Pipeline Grouping and Hash-Tag Tuning**

Pipeline groups are keyed by selected endpoint, not slot.

Several slots owned by one master can share a node pipeline.

Hash tags can reduce endpoint fan-out for related operations:

```txt
order:{42}:status
order:{42}:items
order:{42}:total
```

All three keys use one slot.

## **25.1 Benefits**

Co-locating related keys can:

* Permit same-slot multi-key commands.
* Keep transaction commands on one master.
* Reduce cluster pipeline group count.
* Reduce registry-client acquisition.
* Simplify script and Function routing.

## **25.2 Tradeoff**

A shared hash tag concentrates all tagged keys on one Redis Cluster slot.

Using one tag for too much unrelated data can concentrate load on one slot owner.

Hash-tag design is an application data-distribution decision, not merely a client-side optimization.

---

# **26. Scatter and Cross-Slot Helper Performance**

`scatter()` performs one slot calculation and one node selection per input key.

It groups by endpoint identity.

## **26.1 Concurrent groups**

`mgetAcrossSlots()` and the count helpers execute every endpoint group concurrently.

There is no helper-level:

* Concurrency limit.
* Chunk size.
* Group timeout forwarding.
* AbortSignal forwarding.
* Redirect retry.

## **26.2 Output allocation**

`mgetAcrossSlots()` allocates one output array with the same length as the normalized input list.

Count helpers allocate one Promise/result entry per endpoint group and reduce those counts afterward.

## **26.3 Endpoint grouping limitation**

Different slots on the same endpoint enter one multi-key command.

This can improve apparent batching density, but it does not prove that the generated multi-key command is valid for Redis Cluster.

⚠️ Redis can reject keys from different slots even when the same endpoint currently owns those slots.

## **26.4 Large-group risk**

One endpoint group becomes one Redis command:

```txt
MGET key1 key2 ... keyN
```

or:

```txt
DEL key1 key2 ... keyN
```

No chunking is applied.

Large groups increase:

* Command argument count.
* Encoded command size.
* Temporary key-array retention.
* Reply-array size.
* Failure blast radius.

Use measured application-level chunking when key lists can be large.

---

# **27. `forEachNode()` Performance**

`forEachNode()` takes a snapshot of selected topology nodes and processes them sequentially:

```txt
node 1 acquisition + handler
        │
        ▼
node 2 acquisition + handler
        │
        ▼
node N acquisition + handler
```

## **27.1 Advantages**

Sequential execution:

* Limits simultaneous operational commands.
* Avoids an automatic all-node concurrency burst.
* Preserves topology iteration order.

## **27.2 Cost**

Total time approximates the sum of all node acquisition and handler durations.

The method has no concurrency option.

## **27.3 Registry growth**

Calling `forEachNode()` can create clients for every selected topology node.

A diagnostic action can therefore increase:

* Registry size.
* Socket count.
* Per-node observability state.
* Shutdown work.

Do not use `forEachNode()` merely to inspect clients that have not otherwise been needed unless that resource expansion is intentional.

---

# **28. Dedicated Role-Pool Tuning**

Role pools exist independently for each endpoint and role.

Current pool defaults include:

| Option             |     Default |
| ------------------ | ----------: |
| `min`              |         `0` |
| `acquireTimeoutMs` |  `5,000 ms` |
| `idleTimeoutMs`    | `30,000 ms` |
| `maxWaiters`       |     `2,048` |
| `blocking.max`     |        `16` |
| `transaction.max`  |         `8` |
| `monitor.max`      |         `2` |
| `topology.max`     |         `2` |

## **28.1 Lazy creation**

A role pool is created on first use for one endpoint and role.

With `min: 0`, no duplicate is created until acquired.

## **28.2 Pool warming**

A positive `min` causes the pool to schedule warming through a microtask when the pool is first constructed.

This can reduce later acquisition latency but creates idle connections proactively.

## **28.3 Idle sweep**

Every created role pool with a positive idle timeout owns an unreferenced sweep interval.

A deployment using many endpoint-role combinations can therefore create many pool timers.

## **28.4 Waiter memory**

When a role pool is saturated, acquisition requests are retained as waiters up to `maxWaiters`.

Each waiter can retain:

* Resolve and reject callbacks.
* Timeout state.
* An AbortSignal listener.
* Application Promise state.

Set `maxWaiters` according to the application’s overload policy rather than accepting an unlimited request buildup elsewhere.

## **28.5 First-creation configuration**

A node client caches its role pool.

Configuration supplied after the pool already exists does not rebuild that pool.

Keep role-pool settings consistent at cluster construction instead of varying them unpredictably between calls.

---

# **29. Blocking Commands and Role Pools**

The cluster passes `options.dedicated` to the selected standalone node client.

The current standalone client detects blocking command metadata and, when roles are enabled, can acquire a blocking-role client unless:

```js
{
  dedicated: false,
}
```

is supplied.

## **29.1 Isolation benefit**

Dedicated blocking clients prevent a blocking operation from occupying the selected node client’s ordinary command connection.

## **29.2 Cost**

Every active blocking-role resource is another standalone connection with:

* A parser.
* A pending queue.
* Managers.
* Observability state.
* Connection timers.

Tune the blocking pool maximum according to actual concurrent blocking work.

## **29.3 Backlog behavior**

When the pool maximum is reached, additional operations queue as waiters rather than sharing an occupied blocking connection.

Monitor role-pool pressure through delegated node health and pool snapshots.

---

# **30. Pub/Sub Performance**

Regular subscriptions use one coordinator node client.

Sharded subscriptions calculate a slot for every channel, group channels by master node, and create group subscriptions concurrently.

## **30.1 Per-node Pub/Sub resources**

Each selected node client has an independent `PubSubManager`.

Current manager defaults include:

| Option                         |                Default |
| ------------------------------ | ---------------------: |
| `pubsub.poolSize`              |                    `1` |
| `pubsub.maxHandlerConcurrency` |                   `64` |
| `pubsub.maxBacklog`            |               `10,000` |
| `pubsub.handlerOverflow`       |        `'drop-oldest'` |
| `pubsub.handlerTimeoutMs`      |                    `0` |
| `pubsub.json.thresholdBytes`   |               `64 KiB` |
| `pubsub.json.maxInFlight`      | `4,096`, minimum `128` |
| `pubsub.json.preserveOrder`    |                 `true` |

## **30.2 Connection count**

Each used Pub/Sub pool slot creates a dedicated subscriber connection at that node endpoint.

A sharded subscription spanning `G` masters can therefore create subscriber connections in `G` independent node clients.

Increasing `poolSize` can further increase subscriber connections per selected node.

## **30.3 Handler concurrency**

Each node client independently permits up to its configured handler concurrency.

Total application handler concurrency can therefore be approximately:

```txt
selected Pub/Sub node clients
× per-node handler concurrency
```

unless application handlers impose their own limits.

## **30.4 Backlog memory**

Each node client has an independent handler backlog.

A sharded subscription across several masters can retain several backlogs simultaneously.

## **30.5 JSON parsing**

Small eligible JSON payloads use synchronous `JSON.parse()`.

Payloads at or above the configured threshold can lazily create and use a JSON parse worker pool.

`preserveOrder: true` retains per-channel Promise chains until their JSON tasks complete.

## **30.6 Per-subscription options mismatch**

The cluster methods accept an `options` argument, but the current default `RawNodeRedis` subscription wrappers do not forward that third argument to `PubSubManager`.

Tune the default implementation through constructor-level:

```js
{
  pubsub: {
    // manager configuration
  },
}
```

rather than relying on per-subscription tuning options.

---

# **31. Subscription Setup Fan-Out**

The aggregate subscription handle begins its factory in a microtask.

Regular subscription setup creates one delegated handle.

Sharded setup:

1. Calculates one slot per channel.
2. Selects one master per channel.
3. Groups by master node ID.
4. Runs group creation through `Promise.all()`.

There is no sharded-setup concurrency limiter.

Large channel lists can therefore produce:

* Linear slot-hashing work.
* Large grouping Maps and arrays.
* Concurrent node-client acquisition.
* Concurrent subscriber-connection setup.
* One aggregate readiness wait across all groups.

---

# **32. Observability Overhead**

The cluster coordinator maintains:

* Nine fixed numeric counters.
* A `RedisMetrics` registry.
* A bounded `FlightRecorder`.
* An `AsyncLocalStorage` context object.

## **32.1 Fixed counters**

The fixed counters have constant storage cost and remain active even when observability metrics are disabled.

## **32.2 Metric-series work**

Each metric update can include:

* Metric-name sanitization.
* Label-key sorting.
* Label-string construction.
* Map lookup.
* Counter or histogram update.

The default series limit is:

```txt
4,096
```

per `RedisMetrics` instance.

## **32.3 Histogram work**

`topology_refresh_seconds` uses the current default bucket list.

Each observation searches those bucket boundaries and updates one count, sum, and total.

## **32.4 Flight recorder**

The default recorder retains up to:

```txt
512 events
```

in a circular array.

Appending one record is bounded and overwrites the oldest record after capacity is reached.

The retained payload can still contain topology node summaries, route history, endpoint identities, and error text.

## **32.5 Per-node multiplication**

The same top-level `observability` configuration is forwarded to default registry node clients.

A cluster with many instantiated nodes can therefore maintain one metric registry and flight recorder per node client in addition to the cluster-level instance.

---

# **33. Observability Enablement Nuance**

The cluster and the current default node client derive their observability `enabled` setting differently.

## **33.1 Current behavior**

| Configuration                        | Cluster observability | Default node-client observability              |
| ------------------------------------ | --------------------- | ---------------------------------------------- |
| `{ enabled: false }`                 | Disabled              | Remains enabled unless `metrics` is also false |
| `{ metrics: false }`                 | Remains enabled       | Disabled                                       |
| `{ enabled: false, metrics: false }` | Disabled              | Disabled                                       |
| Omitted                              | Enabled               | Enabled                                        |

> **Code/Integration Mismatch**
>
> `RedisCluster` derives observability enablement from `observability.enabled`, while the current `RawNodeRedis` constructor derives the explicit `enabled` value supplied to its observability object from `observability.metrics !== false`.
>
> Use both fields when the intent is to disable cluster-level and per-node observability under the current source.

## **33.2 Disabling observability does not remove all coordinator allocation**

Even with cluster observability disabled:

* Fixed counters remain.
* Route history is still created.
* Refresh code still constructs the topology snapshot passed to `record()`.
* Event payload snapshots are still created.
* Node clients can retain their own observability unless separately disabled as described above.

---

# **34. Snapshot and Monitoring Cost**

Operational methods are synchronous but can allocate substantial output.

## **34.1 `metrics()`**

`metrics()` performs:

* Fixed counter copy.
* Topology snapshot.
* Full metric-series snapshot.
* Histogram-array copies.

## **34.2 `snapshot()`**

`snapshot()` performs:

* Capability-object creation.
* One top-level topology snapshot.
* One registry snapshot.
* One `metrics()` call.
* A second topology snapshot inside `metrics()`.
* One delegated `health()` call for every instantiated registry client.

## **34.3 `health()`**

`health()` also calls `registry.snapshot()` and therefore invokes delegated node-client health for every current registry client.

## **34.4 `prometheus()`**

`prometheus()`:

1. Clones the metric registry into a snapshot.
2. Iterates all series.
3. Converts histogram counts to cumulative output.
4. Allocates one formatted text string.

## **34.5 Polling guidance**

Use:

```js
cluster.isReady()
```

for a lightweight in-process readiness predicate.

Reserve:

```txt
health()
metrics()
snapshot()
prometheus()
diagnostics().recent()
```

for operational collection at a measured cadence.

Avoid calling `snapshot()` on every application request.

---

# **35. Event-Listener Cost**

Node’s `EventEmitter.emit()` invokes listeners synchronously.

The following events can execute listeners inside important coordinator paths:

```txt
seed:error
topology
topology:moved
topology:error
node:error
node:disconnect
node:reconnecting
ready
close
```

## **35.1 Critical-path examples**

* A `topology` listener runs before a refresh resolves.
* A `topology:moved` listener runs before the redirected command continues to its next attempt.
* A `ready` listener runs before startup connection resolves.
* A `close` listener runs before the close Promise resolves.

Slow listeners add latency directly.

Throwing listeners can also alter control flow as documented in earlier chapters.

Keep cluster listeners short and move expensive application work outside the synchronous emission path.

---

# **36. Two Tuning Tiers**

RawNode Redis Cluster has two separate configuration tiers.

## **36.1 Coordinator-level options**

These are resolved by `RedisCluster` itself:

```txt
maxRedirects
maxTransientRetries
retryDelayMs
retryDelayMaxMs
topologyRefreshIntervalMs
requireFullCoverage
preferClusterShards
readPolicy
unknownClusterKeys
allowTopologyRegression
topologyMaxAgeMs
```

The allowlisted defaults can be overridden through:

```js
{
  cluster: {
    // coordinator options
  },
}
```

## **36.2 Per-node standalone-client options**

The registry forwards non-cluster top-level options to every created node client.

Examples include:

```txt
connectTimeout
autoReconnect
retryStrategy
maxReconnectAttempts
maxOfflineQueue
maxOfflineQueueBytes
offlineQueueStrategy
failFastWhenOffline
batchThreshold
maxWriteBatchBytes
maxWriteBatchParts
flushBudgetParts
parser
parserOptions
roles
pubsub
timeouts
unrefTimers
observability
```

These options must be top-level.

This does not configure node transport batching:

```js
{
  cluster: {
    batchThreshold: 32 * 1024,
  },
}
```

because the registry strips the complete `cluster` object before constructing node clients.

Use:

```js
{
  batchThreshold: 32 * 1024,
}
```

instead.

---

# **37. Production Tuning Matrix**

| Goal                                  | Relevant setting or practice                                                   | Tradeoff                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Reduce routine topology work          | Increase `topologyRefreshIntervalMs`                                           | Routes can remain stale longer                                        |
| Learn topology changes sooner         | Decrease `topologyRefreshIntervalMs`                                           | More Redis commands and 16,384-slot allocation                        |
| Avoid failed SHARDS attempt           | Set `preferClusterShards: false` when the deployment is known to require SLOTS | Gives up SHARDS-first discovery                                       |
| Limit retry tail latency              | Reduce `maxRedirects` or `maxTransientRetries`                                 | More errors reach the caller without recovery                         |
| Increase transient recovery window    | Increase retry counts or delays                                                | More command attempts and longer latency tails                        |
| Reduce node sockets                   | Use master reads, lower role-pool maxima, keep Pub/Sub `poolSize` small        | Less read distribution and dedicated concurrency                      |
| Spread eligible reads                 | Use a replica-oriented read policy                                             | More registry clients, more endpoint groups, possible replication lag |
| Increase write coalescing             | Raise `batchThreshold` within measured limits                                  | More temporary batching and possible added same-turn latency          |
| Yield more often during large flushes | Lower `flushBudgetParts`                                                       | More next-tick scheduling cycles                                      |
| Bound reconnect memory                | Lower per-node offline queue count/bytes                                       | Commands fail earlier while nodes are unavailable                     |
| Bound role pressure                   | Lower `roles.<role>.max` and `maxWaiters`                                      | More acquisition waiting or rejection                                 |
| Reduce idle role sockets              | Lower `idleTimeoutMs`; retain `min: 0`                                         | More connection creation on later acquisition                         |
| Increase Pub/Sub handler throughput   | Raise `maxHandlerConcurrency`                                                  | More concurrent application work                                      |
| Bound Pub/Sub memory                  | Lower `maxBacklog`                                                             | Earlier message-handler drops or overflow                             |
| Reduce monitoring allocation          | Lower `maxSeries`, flight history, and collection cadence                      | Less diagnostic detail                                                |
| Reduce command memory spikes          | Chunk large pipelines and cross-slot lists in application code                 | More application round trips or batches                               |
| Avoid expensive forced overlap        | Use normal `refreshTopology()` calls                                           | A caller may join existing refresh work                               |
| Reduce first-use node latency         | Deliberately warm required nodes                                               | More sockets and startup work                                         |

---

# **38. Retry Tuning**

The outer routed loop permits:

```txt
maxRedirects + 1
```

actual send attempts.

The default:

```txt
maxRedirects = 8
```

therefore permits up to nine attempted sends.

This budget is shared by:

* `MOVED`.
* `ASK`.
* Approved transient retries.

## **38.1 Transient retry count**

The independent transient count defaults to:

```txt
3
```

but the outer routed loop can terminate first.

## **38.2 Backoff**

The delay is:

```txt
min(
  retryDelayMaxMs,
  retryDelayMs × 2^(attempt - 1)
)
```

Defaults:

```txt
25 ms
50 ms
100 ms
```

for the first three approved transient retries.

The default local delay total for three retries is 175 ms, excluding:

* Redis command latency.
* Registry acquisition.
* Topology refresh.
* Pool waiting.
* Event-listener work.

## **38.3 No jitter**

The cluster transient delay has no jitter.

A large number of clients encountering the same transient condition can retry on similar schedules.

Any deployment-level strategy for additional request spreading must be implemented outside this retry loop.

## **38.4 Refresh before retry**

Permitted `READONLY` and `CLUSTERDOWN` retries first await a best-effort topology refresh.

Those retries can be substantially slower than the configured sleep alone.

---

# **39. Illustrative Bounded-Resource Configuration**

The following is a source-valid configuration example, not a built-in production preset.

```js
import {
  createCluster,
} from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    {
      host: '127.0.0.1',
      port: 7000,
    },
    {
      host: '127.0.0.1',
      port: 7001,
    },
  ],
  {
    autoConnect: false,
    lazyConnect: true,

    // RedisCluster coordinator settings.
    cluster: {
      topologyRefreshIntervalMs: 30_000,
      preferClusterShards: true,
      requireFullCoverage: true,

      maxRedirects: 8,
      maxTransientRetries: 3,
      retryDelayMs: 25,
      retryDelayMaxMs: 500,

      readPolicy: 'master',
      unknownClusterKeys: 'reject',
    },

    // Forwarded to every registry-owned node client.
    connectTimeout: 5_000,
    autoReconnect: true,

    maxOfflineQueue: 500,
    maxOfflineQueueBytes:
      8 * 1024 * 1024,
    offlineQueueStrategy: 'error',

    batchThreshold:
      16 * 1024,
    maxWriteBatchBytes:
      16 * 1024 * 1024,
    maxWriteBatchParts:
      16_384,
    flushBudgetParts:
      4_096,

    unrefTimers: true,

    roles: {
      enabled: true,

      transaction: {
        max: 4,
        maxWaiters: 256,
        idleTimeoutMs: 15_000,
      },

      blocking: {
        max: 8,
        maxWaiters: 256,
        idleTimeoutMs: 15_000,
      },

      monitor: {
        max: 1,
        maxWaiters: 16,
      },

      topology: {
        max: 1,
        maxWaiters: 16,
      },
    },

    pubsub: {
      poolSize: 1,
      maxHandlerConcurrency: 32,
      maxBacklog: 2_000,
      handlerOverflow: 'drop-oldest',

      json: {
        thresholdBytes:
          64 * 1024,
        maxInFlight: 512,
        preserveOrder: true,
      },
    },

    observability: {
      maxSeries: 1_024,
      historyLimit: 256,
    },
  },
);

cluster.on('error', (error) => {
  console.error(
    'Redis Cluster error:',
    error,
  );
});

cluster.on(
  'topology:error',
  (error) => {
    console.error(
      'Topology refresh failed:',
      error,
    );
  },
);

try {
  await cluster.connect();

  const reply =
    await cluster.sendCommand([
      'PING',
    ]);

  console.log(reply);
} finally {
  await cluster.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

## **39.1 Configuration interpretation**

* Cluster settings live under `cluster`.
* Node transport and pool settings remain top-level.
* Per-node offline retention is bounded below current defaults.
* Role-pool maxima are lower than the built-in defaults.
* Pub/Sub handler concurrency and backlog are explicitly bounded.
* Observability history and series capacity remain enabled but reduced.
* The application still needs to bound logical command and pipeline concurrency.

---

# **40. Pipeline Chunking Pattern**

`RedisCluster` does not expose a pipeline chunk-size option.

Application-controlled chunking can bound temporary command tickets, encoded parts, pending depth, and output arrays.

```js
async function executeInChunks(
  cluster,
  commands,
  chunkSize = 250,
) {
  const results = [];

  for (
    let offset = 0;
    offset < commands.length;
    offset += chunkSize
  ) {
    const chunk =
      commands.slice(
        offset,
        offset + chunkSize,
      );

    const replies =
      await cluster.pipeline(chunk);

    results.push(...replies);
  }

  return results;
}
```

## **40.1 Behavior**

* Every chunk is routed and grouped independently.
* Chunks execute sequentially in this example.
* Result order follows command order across chunks.
* A failed later chunk does not roll back earlier successful chunks.
* The ideal chunk size must be measured.

A concurrency-controlled chunk scheduler can increase throughput, but it must also bound the number of simultaneously pending chunks.

---

# **41. Measuring Pipeline Fan-Out**

Pipeline endpoint fan-out is not returned by `pipeline()`.

A non-executing placement approximation can be built only for key lists through `scatter()`, not arbitrary command arrays.

For pipeline testing, measure externally:

* Total commands.
* Pipeline latency.
* Registry size before and after.
* Node-client pending depth through health snapshots.
* Redis node command rates.
* Redirect count.
* Event-loop delay.

Do not infer one network batch merely because one cluster pipeline method was called.

One cluster pipeline can become `G` independent node pipelines.

---

# **42. Measurement Checklist**

## **42.1 Coordinator counters**

Inspect:

```js
const metrics =
  cluster.metrics();
```

Relevant fields include:

```txt
commands
errors
moved
ask
transientRetries
topologyRefreshes
topologyFailures
pipelines
scatteredCommands
```

Interpret `commands` as routed attempts rather than logical application calls.

## **42.2 Topology refresh**

Measure:

* Refresh duration histogram.
* Success and error counts.
* SHARDS fallback frequency through diagnostics.
* Topology generation rate.
* Topology age.
* `MOVED` rate after refresh.

## **42.3 Registry pressure**

Inspect:

```js
const health =
  cluster.health();

const nodeStates =
  health.nodes.nodes;
```

With the default registry clients, delegated node health can expose:

* Pending command count.
* Connection pressure.
* Offline queue state.
* Role-pool pressure.
* Pub/Sub pressure.
* Stream state.

## **42.4 Pipeline behavior**

Record:

* Commands per pipeline.
* Endpoint group count through external tracing or node metrics.
* Encoded/request bytes.
* Pending depth.
* Reply bytes.
* Allocation rate.
* Failure rate.
* Latency percentile by pipeline size.

## **42.5 Event-loop behavior**

The module does not expose event-loop delay directly.

Measure it in the deployment environment alongside:

* Large pipeline encoding.
* Large topology refreshes.
* JSON parsing.
* Synchronous event listeners.
* Large pending-queue scans.
* Snapshot/Prometheus collection.

## **42.6 Connection count**

Track:

* `cluster.snapshot().registry.size`.
* Pub/Sub subscriber connections.
* Role-pool active and idle resources.
* Replica clients introduced by read policy.
* Obsolete registry clients retained after topology changes.

---

# **43. Performance Anti-Patterns**

| Anti-pattern                                               | Source-grounded consequence                                                  |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Calling forced topology refresh for every request          | Duplicate topology commands, arrays, rebuilds, invalidations, and events     |
| Treating `maxRedirects` as free resilience                 | More command attempts and potentially long latency tails                     |
| Leaving application concurrency unbounded                  | Unbounded ready-state pending queues across node clients                     |
| Sending extremely large pipelines                          | Large ticket, Promise, Buffer-part, result, and pending-queue allocation     |
| Using encoder safety ceilings as operational batch targets | Potentially extreme memory and event-loop pressure                           |
| Calling `snapshot()` on every request                      | Repeated topology snapshots, metric clones, and per-client health collection |
| Slow synchronous `topology:moved` listeners                | Adds latency directly to redirected command recovery                         |
| Non-idempotent endpoint mapping                            | Repeated remapping and possible duplicate endpoint clients                   |
| Enabling replica reads without connection planning         | More sockets, more endpoint groups, and external replication-lag exposure    |
| Setting large role-pool maxima globally                    | Capacity multiplies independently at every selected endpoint                 |
| Large Pub/Sub backlog on many nodes                        | Memory multiplies across per-node managers                                   |
| Calling `forEachNode()` merely for lightweight inspection  | Can instantiate and retain clients for every selected node                   |
| Assuming topology refresh prunes old clients               | Registry size can grow across topology churn                                 |
| Using cross-slot helpers with unlimited key lists          | One large command per endpoint, no chunking, no helper-level cancellation    |
| Treating `disconnect()` as completed cleanup               | Cleanup proceeds asynchronously without a returned Promise                   |

---

# **44. Source-Confirmed Performance Limitations**

| Limitation                                                                   | Current behavior                                                                                        |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| No benchmark result                                                          | The source bundle includes mechanisms and a benchmark harness, not a result proving cluster performance |
| No adaptive topology interval                                                | Refresh cadence is static                                                                               |
| No adaptive retry tuning                                                     | Retry counts and delays are static                                                                      |
| No retry jitter                                                              | Cluster transient retries use deterministic exponential delays                                          |
| No slot cache                                                                | Every routed key is hashed again                                                                        |
| String keys can be encoded twice                                             | Once for CRC16 routing and again for RESP command encoding                                              |
| No precomputed-slot command API                                              | `routeBy` still hashes the supplied key                                                                 |
| Slotless selection scans topology nodes                                      | `masters()` constructs a new filtered array                                                             |
| Replica selection allocates                                                  | Eligible replicas are mapped and filtered per command                                                   |
| `nearest-replica` is not nearest measured                                    | It uses round-robin eligible-replica selection                                                          |
| `latency-aware` is not latency measured                                      | It uses the same round-robin branch                                                                     |
| Full refresh allocates per-slot routes                                       | Route objects and replica arrays are created for covered slots                                          |
| Full compatibility rebuild allocates an index array                          | It creates and visits 16,384 indexes                                                                    |
| `MOVED` copies the full route array                                          | Immediate patching clones all 16,384 slot references                                                    |
| `MOVED` copies the node Map                                                  | A new Map is created for each patch                                                                     |
| Refresh does not prune clients                                               | Obsolete endpoint clients can remain retained                                                           |
| No registry-size cap                                                         | Registry growth is bounded only by endpoint use and lifecycle                                           |
| No cluster-wide in-flight command cap                                        | Every node client owns an independent pending queue                                                     |
| Node pending queue is unbounded                                              | `WireReplyQueue` does not configure a maximum length                                                    |
| Tombstone inspection scans pending tickets                                   | Large queues add per-reply traversal work                                                               |
| Pipeline has no cluster chunk-size option                                    | Application code controls batch size                                                                    |
| Pipeline groups have no concurrency limit                                    | All endpoint groups start through `Promise.all()`                                                       |
| Cluster pipeline has no item-level redirect replay                           | Stale-route errors can reject an endpoint group                                                         |
| Cross-slot helpers have no chunking                                          | One command is produced per endpoint group                                                              |
| Cross-slot helper options are not forwarded to execution                     | Helper-level timeout and signal values do not reach node commands                                       |
| `forEachNode()` is sequential                                                | No concurrency option is implemented                                                                    |
| Role-pool capacity multiplies per endpoint                                   | Every node-role pair owns an independent pool                                                           |
| Role-pool sweep timers multiply                                              | Every created pool with idle timeout owns an interval                                                   |
| Pub/Sub capacity multiplies per selected node                                | Every node client owns an independent manager                                                           |
| Per-subscription tuning is not applied by default client wrappers            | Constructor-level Pub/Sub configuration is required                                                     |
| Cluster observability and node observability use different enablement fields | Disabling both requires both current flags                                                              |
| `snapshot()` duplicates topology snapshot work                               | Top-level and nested metrics snapshots are separate                                                     |
| Health is not a cheap constant-time probe                                    | It collects health from every instantiated registry client                                              |
| Prometheus output is rebuilt on every call                                   | No formatted-output cache is implemented                                                                |
| Synchronous event listeners remain on critical paths                         | Slow listeners add operation latency                                                                    |
| No automatic performance preset                                              | Every production configuration remains deployment-specific                                              |

---

# **45. Chapter Summary**

The cluster coordinator’s ordinary keyed command path is:

```txt
classify command
      │
      ▼
extract keys
      │
      ▼
hash routing key bytes
      │
      ▼
lookup slot route
      │
      ▼
select master or replica
      │
      ▼
reuse or create node client
      │
      ▼
delegate to per-node transport
```

Its most important performance characteristics are:

* The coordinator retains a fixed 16,384-entry compatibility slot array.
* Every topology object owns another 16,384-entry route array.
* Full refreshes allocate new per-slot route records and perform a full compatibility rebuild.
* Immediate `MOVED` patching copies the full topology slot array and node Map before scheduling a full refresh.
* Key hashing is linear in routed key bytes and has no slot cache.
* String keys are independently encoded for routing and RESP command construction.
* Slotted master selection uses direct route and node lookups.
* Slotless selection scans all topology nodes to construct a master array.
* Replica-oriented reads allocate an eligible-replica array and can increase registry size and pipeline fan-out.
* Registry clients are created lazily and reused by endpoint identity.
* Topology refresh does not prune obsolete registry clients.
* Every registry client owns its own transport, parser, pending queue, managers, observability, Pub/Sub state, and lazy role pools.
* The current pending-reply queue has no hard maximum length.
* Large pending queues also increase tombstone-stat traversal work.
* Per-node transport uses Buffer-part encoding, next-tick batching, socket corking, flush budgets, and backpressure handling.
* Cluster pipelines group by endpoint and run endpoint groups concurrently.
* Pipeline and cross-slot helpers have no built-in application-oriented chunk limit.
* Role-pool and Pub/Sub capacity multiply independently across selected endpoints.
* Observability series and flight-record capacity can also multiply across node clients.
* `snapshot()`, `health()`, and `prometheus()` are operational collection methods rather than request-hot-path primitives.
* Synchronous cluster event listeners can add directly to refresh and redirect latency.
* Production tuning requires measured limits on command concurrency, pipeline size, offline buffering, role pools, subscription handlers, topology refresh, and monitoring cadence.

> No benchmark result is established by this module. Measure topology-refresh cost, routed-command latency, redirect frequency, replica-read behavior, pipeline fan-out, node-connection pressure, allocations, and event-loop delay in the deployment environment.

Reply: “Begin Chapter 16” to continue.
