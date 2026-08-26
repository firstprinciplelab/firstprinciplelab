# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**

## **CHAPTER 4 — Topology Discovery: `CLUSTER SHARDS`, `CLUSTER SLOTS`, Coverage, and Refresh**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`
> Supporting current modules: `src/redis/topology/ClusterTopology.js`, `src/redis/topology/ClusterNodeRegistry.js`, `src/redis/topology/Endpoint.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter. 
>
> Topology parsing and coverage behavior were verified against the current topology implementation. 
> Endpoint mapping and registry lookup behavior were verified against the current supporting modules.  

# **1. Topology Discovery Overview**

`RedisCluster` needs a current mapping from Redis Cluster’s 16,384 slots to the masters and replicas that serve them. It obtains this mapping by sending a topology command through one standalone node client, converting the reply into a `ClusterTopology`, validating coverage, and replacing the coordinator’s active topology.

The default discovery sequence is:

```txt
Selected coordinator client
          │
          ▼
   CLUSTER SHARDS
          │
    ┌─────┴─────┐
    │           │
 accepted     any error
    │           │
    │           ▼
    │     CLUSTER SLOTS
    │           │
    └─────┬─────┘
          ▼
  ClusterTopology parser
          │
          ├─► validate usability
          ├─► validate configured coverage
          └─► apply endpoint mapping
          │
          ▼
 complete-to-incomplete
 regression protection
          │
          ▼
 install topology
          │
          ├─► rebuild compatibility slots
          ├─► invalidate script/function state
          ├─► update metrics and diagnostics
          └─► emit topology
```

Topology discovery is performed:

* During initial connection.
* Through explicit `refreshTopology()` calls.
* On the periodic refresh interval.
* In the background after a `MOVED` redirection.
* As a best-effort reaction to permitted `READONLY` or `CLUSTERDOWN` transient errors.

The initial startup refresh is also the gate that turns a connected startup-node client into a ready cluster coordinator.

---

# **2. Topology Concepts**

Several related objects participate in discovery. They should not be treated as interchangeable.

| Concept            | Meaning                                                                         |
| ------------------ | ------------------------------------------------------------------------------- |
| Startup seed       | A configured endpoint used to begin initial topology discovery                  |
| Coordinator client | The standalone node client selected to send `CLUSTER SHARDS` or `CLUSTER SLOTS` |
| Announced endpoint | The host and port contained in the Redis topology reply                         |
| Mapped endpoint    | The endpoint produced after the configured endpoint mapper is applied           |
| Topology node      | A master or replica record stored in `ClusterTopology.nodes`                    |
| Slot route         | A record naming one master ID and zero or more replica IDs for a slot           |
| Registry client    | An instantiated standalone client owned by `ClusterNodeRegistry`                |
| `cluster.topology` | The current full `ClusterTopology` object                                       |
| `cluster.slots`    | A compatibility array containing existing master-client pointers or `null`      |
| `cluster.nodes`    | A compatibility alias for the registry’s live client map                        |

## **2.1 Topology does not mean every node is connected**

A topology can describe masters and replicas for which no standalone client has yet been created.

Discovery constructs topology records. It does not eagerly call `registry.get()` for every discovered node.

```txt
ClusterTopology.nodes
    ├─ master A ─► endpoint known; registry client may exist
    ├─ master B ─► endpoint known; registry client may not exist
    └─ replica C ─► endpoint known; registry client may not exist
```

A registry client is created later when routing, role acquisition, Pub/Sub placement, node iteration, or another operation actually requests that node.

## **2.2 The compatibility slot array is not the topology**

`cluster.topology.slots` and `cluster.slots` have different contents:

| Surface                     | Entry for slot `n`                                              |
| --------------------------- | --------------------------------------------------------------- |
| `cluster.topology.slots[n]` | Route metadata such as master ID, replica IDs, and range bounds |
| `cluster.slots[n]`          | Existing registry client for the master, or `null`              |

Use `cluster.topology` for topology inspection and routing information.

---

# **3. Public API — `refreshTopology()`**

## **3.1 Signature**

```js
refreshTopology(options = {}): Promise<ClusterTopology>
```

| Characteristic                 | Behavior                                                                                                          |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Classification                 | Public instance API                                                                                               |
| Parameters                     | One optional object                                                                                               |
| Return                         | Promise resolving to the accepted `ClusterTopology` object                                                        |
| Success side effects           | Replaces topology, rebuilds compatibility state, invalidates selected managers, records metrics, emits `topology` |
| Failure                        | Rejects the Promise                                                                                               |
| Synchronous throw              | None intentionally defined by this method; synchronous failures inside its async work become Promise rejections   |
| Chainable                      | No                                                                                                                |
| Input mutation                 | No source-defined mutation of the options object                                                                  |
| Refresh-specific timeout       | ❌ Not implemented                                                                                                 |
| Refresh-specific `AbortSignal` | ❌ Not implemented                                                                                                 |
| Stability                      | Public instance method                                                                                            |

## **3.2 Accepted options**

The method does not validate or normalize its options object.

| Option   | Type expected by current use                  | Default             | Meaning                                                      | Stability                          |
| -------- | --------------------------------------------- | ------------------- | ------------------------------------------------------------ | ---------------------------------- |
| `client` | Object exposing `sendCommand()`               | Selected internally | Sends the topology commands through this client              | Visible but infrastructure-coupled |
| `reason` | Any value suitable for observability metadata | `undefined`         | Included in topology observability records                   | Public operational tag             |
| `force`  | Any value                                     | Falsey              | A truthy value bypasses normal refresh-promise deduplication | Public operational option          |

### **`client`**

When supplied, this client is used directly:

```js
const client = options.client || await this._coordinatorClient();
```

The target does not verify that it:

* Belongs to this cluster.
* Is ready.
* Is a standalone RawNode Redis client.
* Exposes the expected reply-shaping configuration.
* Uses the same endpoint mapper or credentials.

Initial startup supplies its topology-role seed client through this option.

> **Direct-client guidance**
>
> `client` is primarily an infrastructure integration point. Ordinary application refreshes should normally let `RedisCluster` select the coordinator client.

### **`reason`**

`reason` does not affect command choice, parser behavior, coverage rules, generation, or retry logic. It is stored in:

```txt
cluster:topology
cluster:topology-error
```

observability records.

Built-in reasons used by this coordinator include:

```txt
startup
interval
MOVED
READONLY
CLUSTERDOWN
```

Applications may supply their own tag, such as `operator-check`.

### **`force`**

A truthy `force` value bypasses the normal in-flight refresh check:

```js
if (this._refreshPromise && !options.force) {
  return this._refreshPromise;
}
```

This option allows refreshes to overlap. It does not mean:

* Force the Redis server to recalculate topology.
* Ignore full-coverage validation.
* Ignore topology-regression protection.
* Retry failed commands.
* Cancel the existing refresh.
* Prefer another coordinator node.

---

# **4. Refresh Algorithm**

The full source-visible algorithm is:

```txt
refreshTopology(options)
        │
        ├─ active refresh and not forced?
        │       └─ yes ─► adopt active refresh result
        │
        ▼
create new refresh task
        │
        ▼
save previous status
        │
        ├─ ready === true
        │       └─ status = 'refreshing'
        │
        ▼
select client
        │
        ▼
generation = current generation + 1
        │
        ▼
preferClusterShards !== false?
        │
  ┌─────┴─────┐
  │           │
 yes          no
  │           │
  ▼           │
send SHARDS   │
  │           │
  ├─ parse and validate
  │
  ├─ accepted ─────────────┐
  │                        │
  └─ any error             │
          │                │
          ▼                │
      remember             │
      shardsError          │
          │                │
          ▼                │
      send SLOTS ◄─────────┘ when no topology exists
          │
          ▼
      parse and validate
          │
          ▼
complete → incomplete regression?
          │
    ┌─────┴─────┐
    │           │
 reject       accept
                │
                ▼
       install new topology
                │
                ├─ rebuild compatibility slots
                ├─ mark scripts unloaded
                ├─ invalidate Functions state
                ├─ update success metrics
                ├─ record observability
                ├─ emit topology snapshot
                └─ restore status to ready
```

Any error that reaches the outer `catch`:

1. Increments the topology-failure counter.
2. Records an error outcome.
3. Restores the lifecycle status when the raw `ready` flag is true.
4. Rejects the Promise.

The method does not wrap every topology error in a new error class. Parser, mapper, registry, client, application-listener, and Redis errors can propagate according to their original form.

---

# **5. Coordinator-Client Selection**

When `options.client` is absent, topology refresh calls the internal coordinator selector.

```txt
Is cluster neither ready nor connecting?
              │
              └─► call connect()
                       │
                       ▼
Does current topology contain masters?
              │
       ┌──────┴──────┐
       │             │
      yes            no
       │             │
       ▼             ▼
round-robin      round-robin
known master     startup seed
       │             │
       ▼             ▼
registry.get()  registry.getByEndpoint()
```

## **5.1 Known-master selection**

When the topology contains masters, one is selected using the coordinator’s shared round-robin cursor:

```js
masters[this._roundRobin++ % masters.length]
```

The registry is then asked for the corresponding client.

This does not:

* Query all masters concurrently.
* Try every known master during one refresh.
* Measure latency.
* Select the master that produced the previous topology.
* Pin topology work to the original startup seed.

If acquiring the selected master fails, that refresh rejects. A later refresh may select a different master as the shared round-robin cursor advances.

## **5.2 Startup-node fallback**

When no master is available from the current topology, one startup endpoint is selected using the same round-robin cursor.

The registry is asked for that endpoint with role:

```txt
topology
```

One refresh does not loop through every startup node. Sequential multi-seed fallback belongs to the initial connection loop, not to ordinary standalone `refreshTopology()` calls.

## **5.3 Startup supplies a client directly**

Initial connection performs:

```js
await this.refreshTopology({
  client,
  reason: 'startup',
  force: true,
});
```

This prevents the startup refresh from needing to select another coordinator client.

## **5.4 Calling refresh before `connect()`**

Calling:

```js
await cluster.refreshTopology();
```

while the coordinator is still in `wait` can cause `_coordinatorClient()` to invoke `connect()`.

Initial connection then runs its own forced startup refresh. After connection finishes, the original refresh operation can continue and perform another topology request.

For deterministic startup with one intentional initial refresh:

```js
await cluster.connect();
```

before calling `refreshTopology()` explicitly.

---

# **6. `CLUSTER SHARDS` Preference and `CLUSTER SLOTS` Fallback**

The effective default is:

```txt
preferClusterShards = true
```

The runtime condition is:

```js
this.options.preferClusterShards !== false
```

Only exact boolean `false` disables the SHARDS attempt.

## **6.1 Discovery matrix**

| Effective `preferClusterShards`                 | First command    | Fallback                                    |
| ----------------------------------------------- | ---------------- | ------------------------------------------- |
| Omitted / `true`                                | `CLUSTER SHARDS` | `CLUSTER SLOTS` after any SHARDS-path error |
| `false`                                         | `CLUSTER SLOTS`  | None                                        |
| `null`, `0`, `''`, or another non-`false` value | `CLUSTER SHARDS` | `CLUSTER SLOTS` after any SHARDS-path error |

Constructor type validation is not performed. Use actual booleans.

## **6.2 What counts as a SHARDS failure**

The SHARDS `try` block includes both the Redis call and topology construction:

```js
try {
  const reply = await client.sendCommand(
    ['CLUSTER', 'SHARDS'],
    { dedicated: false },
  );

  topology = ClusterTopology.fromShards(reply, parserOptions);
} catch (error) {
  shardsError = error;
}
```

Fallback therefore occurs after any error from:

* The node client.
* The network or parser beneath that client.
* A Redis error reply.
* A non-array SHARDS reply.
* Malformed topology data that causes parsing to throw.
* Endpoint normalization or endpoint mapping.
* An unusable SHARDS topology.
* Full-coverage validation.

The code does not restrict fallback to an “unknown command” error.

## **6.3 Accepted partial SHARDS replies do not trigger fallback**

When `requireFullCoverage` is not exactly `true`, `fromShards()` can accept a partial topology if it still contains:

* At least one covered slot.
* At least one parsed node.

Once the parser returns a `ClusterTopology`, `CLUSTER SLOTS` is not attempted merely because:

* `topology.complete === false`.
* `topology.errors` is non-empty.
* Some malformed shards or ranges were skipped.

## **6.4 SHARDS failure followed by SLOTS success**

When SHARDS fails but SLOTS succeeds:

* The overall refresh resolves.
* `topology.source` is `CLUSTER SLOTS`.
* The internal topology-success counter increases once.
* The topology-failure counter does not increase.
* No `topology:error` event is emitted by the refresh itself.
* The SHARDS error message is included in the successful `cluster:topology` observability record.

There is no dedicated SHARDS-fallback event or counter.

## **6.5 Both commands fail**

When the SLOTS path rejects, that SLOTS-path error becomes the refresh rejection.

The earlier SHARDS error is not attached to a composite public error by this method.

> **Diagnostic implication**
>
> The public rejection may describe only the SLOTS failure. Observability retains the SHARDS error only on the successful-fallback record, not on the final error record.

---

# **7. Redis Request and Reply Separation**

## **7.1 SHARDS-preferred discovery**

| Layer                  | Behavior                                                                                |
| ---------------------- | --------------------------------------------------------------------------------------- |
| RawNode Redis sends    | `CLUSTER SHARDS` using `{ dedicated: false }`                                           |
| Redis normally replies | ⚠️ External Redis behavior: a SHARDS topology reply or Redis error                      |
| `ClusterTopology` does | Parses shard records, nodes, slot ranges, endpoint mapping, and coverage                |
| `RedisCluster` exposes | A `ClusterTopology` on success, or attempts `CLUSTER SLOTS` after any SHARDS-path error |

## **7.2 SLOTS discovery**

| Layer                  | Behavior                                                             |
| ---------------------- | -------------------------------------------------------------------- |
| RawNode Redis sends    | `CLUSTER SLOTS` using `{ dedicated: false }`                         |
| Redis normally replies | ⚠️ External Redis behavior: a SLOTS topology reply or Redis error    |
| `ClusterTopology` does | Parses ranges, master/replica arrays, endpoint mapping, and coverage |
| `RedisCluster` exposes | A `ClusterTopology`, or a rejected refresh Promise                   |

## **7.3 Reply conversion boundary**

This cluster coordinator does not itself convert the raw Redis reply’s Buffers, arrays, Maps, or objects before passing them to `ClusterTopology`.

Reply shaping before topology parsing belongs to the selected standalone client and its protocol layer.

`ClusterTopology` explicitly handles:

* Array-based `CLUSTER SLOTS` replies.
* Top-level array-based SHARDS replies.
* SHARDS entries represented as JavaScript `Map` objects.
* SHARDS entries represented as ordinary objects.
* Buffer values through endpoint text conversion.

---

# **8. Parsing `CLUSTER SHARDS`**

`ClusterTopology.fromShards(reply, options)` creates a fresh topology from the SHARDS reply. 

## **8.1 Top-level validation**

The reply must be an array.

Otherwise it throws:

```txt
CLUSTER SHARDS returned a non-array reply.
```

with code:

```txt
REDIS_CLUSTER_TOPOLOGY_INVALID
```

## **8.2 Per-shard structure**

Each array item is converted as follows:

* A JavaScript `Map` becomes a null-prototype object using textual keys.
* An ordinary object is used directly.
* Any other value becomes an empty object.

The parser reads:

```txt
shard.slots
shard.nodes
```

Each must be an array to participate. Missing or differently shaped values are treated as empty arrays.

## **8.3 SHARDS node parsing**

For every raw node:

| Field               | Source behavior                                                                  |
| ------------------- | -------------------------------------------------------------------------------- |
| `role`              | Exact lowercased `replica` becomes `replica`; every other value becomes `master` |
| `id`                | `id`, then `node_id`, converted to text                                          |
| Announced host      | First available of `endpoint`, `hostname`, `ip`, or `host`                       |
| Announced port      | Numeric conversion, falling back to `6379` when non-finite                       |
| `masterId`          | `master`, then `master_id`, otherwise `null`                                     |
| `health`            | Reply value, defaulting to `online`                                              |
| `replicationOffset` | Numeric conversion of the supported offset fields                                |
| `endpoint`          | Result of endpoint mapping                                                       |

A node is skipped when its announced host is:

```txt
empty
?
```

Endpoint normalization or mapper failures are not recorded as soft parser diagnostics. They throw from the SHARDS parser and trigger the coordinator’s SLOTS fallback.

## **8.4 Master selection**

The first parsed node whose role is `master` becomes the shard’s route master.

When no master is present, the parser records:

```js
{
  shardIndex,
  reason: 'master-missing',
}
```

The shard’s slot ranges are then skipped.

Replicas missing a `masterId` are assigned the selected master’s ID.

## **8.5 Slot-range parsing**

`shard.slots` is interpreted as pairs:

```txt
[start0, end0, start1, end1, ...]
```

Each pair must satisfy:

```txt
start and end are integers
0 <= start
start <= end
end < 16,384
```

An invalid pair records:

```js
{
  shardIndex,
  reason: 'range-bounds',
  start,
  end,
}
```

An unmatched final slot value in an odd-length `slots` array is ignored because the loop processes only complete pairs.

## **8.6 Generated routes**

For every valid slot in every accepted range, the parser stores a frozen route:

```js
{
  master: master.id,
  replicas: Object.freeze([...replicaIds]),
  start,
  end,
}
```

The route object itself is frozen.

If valid ranges overlap:

* The later assignment replaces the earlier route for overlapping slots.
* The covered-slot count increases only for slots that were previously empty.
* No explicit overlap diagnostic is recorded.

## **8.7 Resulting source value**

An accepted SHARDS topology reports:

```js
topology.source === 'CLUSTER SHARDS'
```

---

# **9. Parsing `CLUSTER SLOTS`**

`ClusterTopology.fromSlots(reply, options)` builds the same high-level topology model from the older range-oriented reply shape.

## **9.1 Top-level validation**

The reply must be an array.

Otherwise it throws:

```txt
CLUSTER SLOTS returned a non-array reply.
```

with code:

```txt
REDIS_CLUSTER_TOPOLOGY_INVALID
```

## **9.2 Range shape**

Each range must contain at least:

```txt
[
  startSlot,
  endSlot,
  masterNode
]
```

Additional node entries are interpreted as replicas.

A malformed range records:

```js
{
  rangeIndex,
  reason: 'range-shape',
}
```

and is skipped.

## **9.3 Range bounds**

`startSlot` and `endSlot` must be integers satisfying:

```txt
0 <= startSlot <= endSlot < 16,384
```

Invalid bounds record:

```js
{
  rangeIndex,
  reason: 'range-bounds',
  start,
  end,
}
```

## **9.4 Master and replica arrays**

A node entry must be an array with at least two values:

```txt
[
  host,
  port,
  optionalNodeId,
  ...optionalMetadata
]
```

The parser constructs:

```js
{
  id,
  endpoint,
  announced,
  role,
  masterId,
  health: 'online',
  metadata,
}
```

| Node behavior | Master                                     | Replica                     |
| ------------- | ------------------------------------------ | --------------------------- |
| `role`        | `master`                                   | `replica`                   |
| `masterId`    | `null`                                     | Selected master’s ID        |
| Invalid array | Records `master-shape` and skips the range | Silently skips that replica |
| Health value  | Locally assigned `online`                  | Locally assigned `online`   |

Node IDs use the reply’s third value when present. Otherwise they fall back to endpoint identity.

## **9.5 Route construction**

Each slot receives a frozen route containing:

* Master node ID.
* Frozen copy of the replica-ID array.
* Original range start.
* Original range end.

As with SHARDS parsing, later overlapping ranges overwrite earlier slot assignments without a dedicated overlap error.

## **9.6 Resulting source value**

An accepted SLOTS topology reports:

```js
topology.source === 'CLUSTER SLOTS'
```

---

# **10. Coverage and Usability Validation**

Every topology contains a fixed 16,384-entry slot array.

A slot is covered when its entry is assigned a route.

```txt
coveredSlots = number of unique assigned slot indexes
complete     = coveredSlots === 16,384
missingSlots = 16,384 - coveredSlots
```

## **10.1 Baseline usability**

Both parsers call:

```js
topology.assertUsable(options);
```

The default minimum is:

```txt
minimumCoveredSlots = 1
```

`RedisCluster` does not override `minimumCoveredSlots`, so a topology is minimally usable only when:

```txt
coveredSlots >= 1
nodes.size >= 1
```

Otherwise the parser throws:

```txt
Redis Cluster topology did not contain a usable master/slot mapping.
```

with code:

```txt
REDIS_CLUSTER_TOPOLOGY_UNUSABLE
```

## **10.2 Full coverage**

The coordinator forwards:

```js
requireFullCoverage:
  this.options.requireFullCoverage === true
```

Full coverage is enforced only when the effective value is exact boolean `true`.

An incomplete topology then throws:

```txt
Redis Cluster topology covers <covered>/16384 slots.
```

with code:

```txt
REDIS_CLUSTER_TOPOLOGY_INCOMPLETE
```

## **10.3 Coverage matrix**

| `requireFullCoverage` | Accepted topology                                               |
| --------------------- | --------------------------------------------------------------- |
| Omitted               | All 16,384 slots must be covered                                |
| `true`                | All 16,384 slots must be covered                                |
| `false`               | At least one slot and one node are required                     |
| `'true'`              | Treated as not exactly `true`; partial topology can be accepted |
| `1`                   | Treated as not exactly `true`; partial topology can be accepted |
| `null`                | Treated as not exactly `true`; partial topology can be accepted |

Use boolean values rather than relying on coercion.

## **10.4 Parser diagnostics do not always mean rejection**

Malformed shards or ranges are collected in:

```js
topology.errors
```

The topology may still be accepted when:

* Enough valid data remains to satisfy baseline usability.
* Full coverage is either achieved or not required.

A topology may therefore be:

```txt
complete === true
errors.length > 0
```

Completeness measures slot coverage. It does not prove:

* Every reply entry was valid.
* Every node is healthy.
* Every announced endpoint is reachable.
* Every registry client has connected.
* Every master has a replica.
* The snapshot is free of overlapping ranges.

---

# **11. Topology-Related Constructor Options**

Three topology options receive built-in defaults and may be overridden by `options.cluster`.

| Option                      |    Built-in default |    Top-level override |           Nested `cluster` override | Runtime test                           |
| --------------------------- | ------------------: | --------------------: | ----------------------------------: | -------------------------------------- |
| `preferClusterShards`       |              `true` |                   Yes |                                 Yes | `!== false`                            |
| `requireFullCoverage`       |              `true` |                   Yes |                                 Yes | `=== true`                             |
| `topologyRefreshIntervalMs` |            `30_000` |                   Yes |                                 Yes | Numeric, finite, greater than zero     |
| `allowTopologyRegression`   | No explicit default |                   Yes |                        No promotion | `=== true`                             |
| `mapEndpoint`               |                None | Preferred when truthy | Used when top-level value is falsey | Function checked by endpoint utilities |

## **11.1 Relevant precedence**

For the first three options:

```txt
built-in default
       │
       ▼
top-level options
       │
       ▼
options.cluster override
```

For example:

```js
const cluster = createCluster(nodes, {
  requireFullCoverage: false,

  cluster: {
    requireFullCoverage: true,
  },
});
```

The effective value is `true`.

## **11.2 `allowTopologyRegression` is top-level**

`allowTopologyRegression` is not included in the nested override allowlist.

This works:

```js
{
  allowTopologyRegression: true
}
```

This nested value alone is not promoted to the field read by the regression guard:

```js
{
  cluster: {
    allowTopologyRegression: true
  }
}
```

## **11.3 Endpoint-mapper precedence**

The registry receives:

```js
options.mapEndpoint ||
options.cluster?.mapEndpoint
```

A truthy top-level mapper wins. A falsey top-level value allows the nested mapper to be selected.

---

# **12. Complete-to-Incomplete Regression Protection**

After parsing and coverage validation, `RedisCluster` checks whether the new topology would replace a complete topology with an incomplete one.

```js
if (
  this.topology?.complete &&
  !topology.complete &&
  this.options.allowTopologyRegression !== true
) {
  // Reject.
}
```

## **12.1 Protected transition**

```txt
current topology: complete
incoming topology: incomplete
```

is rejected by default.

The error is:

```txt
Refusing to replace a complete Redis Cluster topology with an incomplete snapshot.
```

with code:

```txt
REDIS_CLUSTER_TOPOLOGY_REGRESSION
```

Its details contain:

```js
{
  previous: this.topology.snapshot(),
  incoming: topology.snapshot(),
}
```

## **12.2 Transition matrix**

| Current topology | Incoming topology     | `requireFullCoverage` | `allowTopologyRegression` | Result                                               |
| ---------------- | --------------------- | --------------------: | ------------------------: | ---------------------------------------------------- |
| None             | Complete              |                   Any |                       Any | Accepted                                             |
| None             | Incomplete but usable |               `false` |                       Any | Accepted                                             |
| Incomplete       | Incomplete but usable |               `false` |                       Any | Accepted                                             |
| Incomplete       | Complete              |                   Any |                       Any | Accepted                                             |
| Complete         | Incomplete            |                `true` |                       Any | Parser rejects as incomplete before regression check |
| Complete         | Incomplete            |               `false` |          Not exact `true` | Rejected as regression                               |
| Complete         | Incomplete            |               `false` |                    `true` | Accepted                                             |

To permit a complete-to-incomplete transition, both conditions are necessary:

```js
{
  requireFullCoverage: false,
  allowTopologyRegression: true,
}
```

## **12.3 Scope of protection**

The guard checks only:

```txt
complete → incomplete
```

It does not compare:

* Number of nodes.
* Number of masters.
* Number of replicas.
* Number or severity of parser diagnostics.
* Endpoint changes.
* Health changes.
* Whether an incomplete topology lost additional covered slots.
* Whether the generation is newer than an overlapping refresh.

The guard runs before `this.topology` is assigned, so a regression rejection preserves the previously installed topology.

---

# **13. Endpoint Mapping**

Topology replies may announce addresses that applications cannot use directly, such as container-local or private network endpoints.

RawNode Redis applies the configured endpoint mapper while constructing topology nodes.

```txt
Redis-announced endpoint
          │
          ▼
parseRedisAddress()
          │
          ▼
mapEndpoint mapper
          │
          ▼
parse and validate mapped result
          │
          ▼
topologyNode.endpoint
```

The original announcement is retained separately:

```txt
topologyNode.announced
topologyNode.endpoint
```

## **13.1 Mapper call behavior**

The endpoint utility:

1. Normalizes the announced endpoint.
2. Calls the mapper when it is a function.
3. Uses the mapper’s truthy return value when provided.
4. Keeps the original normalized endpoint when the mapper returns a falsey value.
5. Normalizes and validates the mapped result.

## **13.2 Context for SLOTS nodes**

The mapper receives normalized host and port plus context that can include:

```txt
rangeIndex
nodeId
role
announced
masterId       for replicas
```

## **13.3 Context for SHARDS nodes**

The mapper context can include:

```txt
nodeId
role
announcedHostname
announced
```

## **13.4 Mapper failures**

An invalid mapped endpoint can produce:

```txt
REDIS_ENDPOINT_INVALID
```

Behavior depends on where the failure occurs:

| Path                            | Mapper error behavior                                        |
| ------------------------------- | ------------------------------------------------------------ |
| SHARDS parsing                  | Caught as a SHARDS-path error; coordinator attempts SLOTS    |
| SLOTS parsing                   | Rejects the refresh                                          |
| Later registry acquisition      | Rejects that node-client acquisition                         |
| Compatibility `registry.peek()` | The registry catches endpoint-ID failures and returns `null` |

## **13.5 Mapper idempotence**

The topology parser applies the mapper when constructing topology nodes.

The current registry also applies its mapper when later normalizing a topology node for client acquisition.

A mapper may therefore receive an endpoint that was already mapped.

> **Operational requirement**
>
> Implement `mapEndpoint` as an idempotent transformation. Applying it more than once should produce the same reachable endpoint.

## **13.6 Security boundary**

Announced topology endpoints originate from a Redis reply and should be treated as untrusted infrastructure input.

The mapper can be used to constrain or rewrite announced addresses, but this module does not independently implement:

* Endpoint allowlists.
* DNS allowlists.
* Network-zone validation.
* Certificate-host validation.
* Automatic rejection of private or public address ranges.

---

# **14. The Accepted `ClusterTopology` Object**

A successful parser returns a `ClusterTopology` with these visible fields:

| Field          | Type                   | Meaning                                                                       |
| -------------- | ---------------------- | ----------------------------------------------------------------------------- |
| `generation`   | Number                 | Generation assigned by the coordinator                                        |
| `createdAt`    | Number                 | Construction timestamp                                                        |
| `source`       | String                 | `CLUSTER SHARDS`, `CLUSTER SLOTS`, or another topology source such as `MOVED` |
| `slots`        | Array of length 16,384 | Route record or `null` for each slot                                          |
| `nodes`        | `Map`                  | Node ID to topology-node record                                               |
| `complete`     | Boolean                | Whether all 16,384 slots are covered                                          |
| `coveredSlots` | Number                 | Number of unique covered slots                                                |
| `errors`       | Array                  | Non-fatal parser diagnostics                                                  |

## **14.1 Generation assignment**

A full refresh calculates:

```js
const generation =
  (this.topology?.generation || 0) + 1;
```

An initial accepted topology normally receives generation `1`.

Every successful full refresh requests the next generation even when Redis returns logically identical topology data.

There is no content-equality test or unchanged-topology suppression.

## **14.2 Creation time**

Unless explicitly supplied to the constructor, `createdAt` is set when the new topology object is constructed.

A successful refresh therefore resets the topology age used by `health()`.

## **14.3 Route lookup**

The supporting topology implementation performs route lookup through its fixed slot array:

```js
topology.route(slot)
```

A valid integer slot from `0` through `16,383` returns the route or `null`.

## **14.4 Container mutability**

Parsed route objects and route replica arrays are frozen.

The following containers are not frozen by `ClusterTopology`:

* The `ClusterTopology` instance.
* Its `slots` array.
* Its `nodes` Map.
* Topology-node records.
* Its `errors` array.

Treat the topology as read-only application state even though JavaScript does not fully enforce immutability.

---

# **15. Topology Snapshots**

`topology.snapshot()` returns an operational summary rather than the full route table.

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

## **15.1 Snapshot omissions**

The snapshot does not include:

* The 16,384-entry slot array.
* Individual slot-route records.
* Route range bounds.
* Replica arrays for each slot.
* SLOTS node metadata.
* SHARDS replication offsets.

For slot-level inspection, use the returned `ClusterTopology` object’s route API or its `slots` field rather than the event snapshot.

## **15.2 Return value versus event payload**

| Surface                           | Value                         |
| --------------------------------- | ----------------------------- |
| `await cluster.refreshTopology()` | Full `ClusterTopology` object |
| `cluster.topology`                | Same accepted topology object |
| `topology` event payload          | `topology.snapshot()`         |
| `ready` event’s `topology` field  | `topology.snapshot()`         |
| `metrics().topology`              | `topology.snapshot()`         |
| `snapshot().topology`             | `topology.snapshot()`         |

---

# **16. Successful Topology Commit**

After validation and regression protection, the coordinator performs the following actions in order:

| Order | Action                                                    |
| ----: | --------------------------------------------------------- |
|     1 | Assigns `this.topology = topology`                        |
|     2 | Rebuilds all compatibility slot pointers                  |
|     3 | Calls `scripts.markUnloaded()` when available             |
|     4 | Calls `functions.invalidate()` when available             |
|     5 | Increments `_metrics.topologyRefreshes`                   |
|     6 | Records success metrics and refresh duration              |
|     7 | Records `cluster:topology` diagnostics                    |
|     8 | Emits `topology` with a snapshot                          |
|     9 | Sets `status = 'ready'` when the raw `ready` flag is true |
|    10 | Resolves with the `ClusterTopology`                       |

## **16.1 Script and Function invalidation**

Every accepted full refresh invalidates selected deployment state:

```txt
scripts.markUnloaded()
functions.invalidate()
```

This happens even when:

* The topology is logically unchanged.
* No node endpoint changed.
* The refresh used the same source command.
* The generation changed only because a refresh occurred.

The coordinator does not compare script or Function state across topology generations.

## **16.2 No registry pruning**

An accepted topology does not remove registry clients whose nodes disappeared from the new snapshot.

This method does not call:

```txt
registry.remove()
```

Previously created clients remain registry-owned until another explicit removal path or cluster shutdown handles them.

## **16.3 No transactional rollback after assignment**

The outer `try/catch` covers operations both before and after:

```js
this.topology = topology;
```

An error from a later operation—such as a manager invalidation hook, observability method, or `topology` event listener—can make `refreshTopology()` reject after the new topology has already been installed.

No rollback restores the preceding topology.

Consequences can include:

* `refreshTopology()` rejects while `cluster.topology` points to the new object.
* The topology-success counter may already have increased.
* The topology-failure counter then also increases.
* Both success and failure observability outcomes can be recorded for one post-commit failure.

> **Listener safety**
>
> Keep `topology` listeners non-throwing. Catch application errors inside the listener rather than allowing them to propagate into refresh control flow.

---

# **17. Compatibility Slot-Map Rebuilding**

A full refresh calls:

```js
this._rebuildCompatibilitySlots();
```

The helper visits all 16,384 slot indexes.

For each slot it:

1. Reads the topology route.
2. Resolves the route’s master topology node.
3. Calls `registry.peek(node)`.
4. Stores the existing client or `null`.

```txt
topology route
      │
      ▼
master topology node
      │
      ▼
registry.peek(node)
      │
 ┌────┴────┐
 │         │
client    null
 │         │
 ▼         ▼
cluster.slots[n]
```

## **17.1 `peek()` does not create a client**

`ClusterNodeRegistry.peek()` performs only a map lookup.

It does not:

* Connect to the node.
* Create a standalone client.
* Verify readiness.
* Remove closed clients.
* Acquire a role lease.

A fully covered topology can therefore coexist with:

```js
cluster.slots.some((entry) => entry === null)
```

## **17.2 Master pointers only**

The compatibility array stores the route master’s client.

It does not store:

* Replica clients.
* Route metadata.
* Node IDs.
* Endpoint objects.
* Master and replica arrays.

## **17.3 Full rebuild allocation**

The current full rebuild constructs an index array equivalent to:

```js
[0, 1, 2, ..., 16383]
```

and then visits each slot.

This is separate from the 16,384-slot array created by each new `ClusterTopology`.

## **17.4 Registry clients remain separate**

A topology replacement updates compatibility pointers but does not remove clients from:

```js
cluster.nodes
cluster.registry.clients
```

The compatibility `nodes` Map may therefore contain clients not referenced by the current slot map.

---

# **18. Refresh Concurrency and `force`**

`RedisCluster` uses `_refreshPromise` to coordinate ordinary refreshes.

## **18.1 Normal deduplication**

When a refresh is active:

```js
cluster.refreshTopology();
cluster.refreshTopology();
cluster.refreshTopology();
```

all non-forced calls adopt the same underlying refresh work and settlement.

```txt
call A ─┐
call B ─┼─► one topology command sequence
call C ─┘
```

Callers should rely on shared work, not exact Promise object identity, because `refreshTopology()` is itself an async method.

## **18.2 Forced overlap**

A truthy `force` starts another refresh even when one is active.

```txt
refresh A ───────────────────────►
           refresh B (forced) ───────►
```

The existing refresh is not cancelled or awaited before B begins.

## **18.3 Last completion can win**

Each successful refresh assigns:

```js
this.topology = topology;
```

There is no generation comparison, request sequence number, or stale-result guard before assignment.

When forced refreshes overlap:

* Either result can finish first.
* The refresh finishing last can overwrite the earlier result.
* Both can emit `topology`.
* Both can invalidate script and Function state.
* Both can increment success metrics.

## **18.4 Duplicate generation values are possible**

Each task calculates its generation near the start:

```js
(currentGeneration || 0) + 1
```

Two overlapping tasks can both read the same current generation and both construct, for example, generation `7`.

Generation identifies the value assigned by the task; it is not a globally serialized refresh ticket under forced concurrency.

## **18.5 `_refreshPromise` tracks only the newest forced task**

When a forced task starts, `_refreshPromise` is replaced with its wrapper.

An older task’s `finally` clears the field only when the field still points to that older wrapper.

If the newer task finishes first, `_refreshPromise` can become `null` while an older forced task is still running. A subsequent normal call can then start another refresh.

## **18.6 Status is not an active-refresh counter**

Overlapping tasks share one string status.

One refresh can set:

```txt
status = 'ready'
```

while another forced refresh is still active.

Under forced overlap:

```js
cluster.isConnecting()
```

is not guaranteed to indicate that every refresh operation has completed.

## **18.7 Recommended use**

Use normal refreshes for:

* Operator checks.
* Scheduled refresh.
* Application-triggered refresh.
* Most recovery workflows.

Reserve `force: true` for cases where deliberately overlapping an active refresh is acceptable.

Initial startup uses it because the seed loop must perform its topology request even when another refresh Promise is present.

---

# **19. Lifecycle Status During Refresh**

## **19.1 Refresh after readiness**

When `ready === true`, a refresh changes:

```txt
status: ready → refreshing
```

The raw `ready` property remains `true`.

During the operation:

```txt
cluster.ready        === true
cluster.status       === 'refreshing'
cluster.isReady()    === false
cluster.isConnecting() === true
```

## **19.2 Successful status restoration**

After emitting `topology`, the method sets:

```txt
status = 'ready'
```

when the raw `ready` flag is true.

The `topology` listener therefore normally runs while:

```txt
status === 'refreshing'
isReady() === false
```

## **19.3 Startup refresh**

During startup, `ready` is still false. `_doRefresh()` does not change the status to `refreshing`.

A startup topology listener normally observes:

```txt
status === 'connecting'
ready === false
isReady() === false
```

The seed loop later sets the cluster to `ready` and emits the separate `ready` event.

## **19.4 Failed refresh**

When the cluster was already ready, failure restores the previous operational status.

The raw `ready` flag remains true.

A failed ordinary refresh therefore does not, by itself:

* Clear the installed topology.
* Mark the coordinator not ready.
* Close node clients.
* Re-run startup-seed discovery.
* Schedule a topology backoff loop.

An error before topology assignment normally leaves the previous topology intact. Post-assignment failures are subject to the no-rollback behavior described earlier.

---

# **20. Topology Events**

| Event            | Payload                          | When it fires                                          | Emitted by             |
| ---------------- | -------------------------------- | ------------------------------------------------------ | ---------------------- |
| `topology`       | `ClusterTopology.snapshot()`     | A full topology refresh reaches the commit event step  | `_doRefresh()`         |
| `topology:error` | Error                            | A wrapped periodic or MOVED background refresh rejects | Timer or MOVED wrapper |
| `topology:moved` | `{ slot, endpoint, generation }` | One slot is patched after a `MOVED` reply              | `_applyMoved()`        |
| `ready`          | `{ topology: snapshot }`         | Initial seed discovery completes                       | `_connectFromSeeds()`  |
| `seed:error`     | `{ seed, error }`                | A startup seed fails connection or topology discovery  | `_connectFromSeeds()`  |

## **20.1 Explicit refresh rejection does not emit `topology:error`**

This call:

```js
await cluster.refreshTopology();
```

returns or rejects directly.

`refreshTopology()` itself does not automatically emit `topology:error`.

Applications must catch explicit refresh failures:

```js
try {
  await cluster.refreshTopology({
    reason: 'operator-check',
  });
} catch (error) {
  console.error('Topology refresh failed:', error);
}
```

## **20.2 Background wrappers emit `topology:error`**

The following target-owned background paths attach an error handler:

```txt
periodic interval
MOVED-triggered background refresh
```

Their rejection is converted into:

```js
cluster.emit('topology:error', error);
```

The best-effort refresh performed for `READONLY` or `CLUSTERDOWN` catches and discards its refresh error rather than emitting `topology:error`.

## **20.3 No fallback event**

There is no event specifically indicating:

```txt
CLUSTER SHARDS failed; CLUSTER SLOTS was used
```

Inspect:

```js
topology.source
```

after success to identify the accepted parser source.

## **20.4 Listener exceptions are not isolated**

The coordinator uses ordinary `EventEmitter.emit()` calls.

A throwing `topology` listener propagates into the refresh task and can turn an otherwise committed refresh into a rejected Promise.

A throwing `topology:error` listener can propagate from the background rejection handler.

---

# **21. Periodic Refresh**

The refresh scheduler is created only after successful initial connection.

```js
this._scheduleRefresh();
```

## **21.1 Scheduling condition**

The effective interval is calculated with:

```js
Number(this.options.topologyRefreshIntervalMs)
```

A timer is created only when the result is:

```txt
finite
greater than zero
```

and no timer already exists.

| Configured value   | Numeric result | Timer    |
| ------------------ | -------------: | -------- |
| Omitted            |        `30000` | Enabled  |
| `30000`            |        `30000` | Enabled  |
| `'30000'`          |        `30000` | Enabled  |
| `0`                |            `0` | Disabled |
| `null`             |            `0` | Disabled |
| `''`               |            `0` | Disabled |
| `-1`               |           `-1` | Disabled |
| `Infinity`         |     `Infinity` | Disabled |
| Non-numeric string |          `NaN` | Disabled |

## **21.2 Timer behavior**

Each interval tick calls:

```js
refreshTopology({
  reason: 'interval',
});
```

This is a normal, non-forced refresh. An active refresh is therefore reused rather than overlapped by the timer.

The timer is unreferenced when `unref()` is available:

```js
this._refreshTimer.unref?.();
```

The refresh interval does not, by itself, keep the Node.js process alive.

## **21.3 Failure behavior**

A rejected interval refresh emits:

```txt
topology:error
```

There is no topology-specific:

* Retry delay.
* Exponential backoff.
* Jitter.
* Immediate retry.
* Alternate-master loop.
* Seed loop.
* Automatic interval suspension.

The next interval tick makes another normal attempt.

## **21.4 Option mutation does not reschedule the timer**

Once `_refreshTimer` exists, `_scheduleRefresh()` returns without creating another timer.

Mutating:

```js
cluster.options.topologyRefreshIntervalMs
```

does not reschedule the active interval.

The current module exposes no public timer-reconfiguration method.

## **21.5 Cleanup**

`close()` clears the timer and sets `_refreshTimer` to `null`.

---

# **22. Immediate `MOVED` Patch Versus Full Refresh**

A `MOVED` reply does not wait for a full discovery round before adjusting the affected slot.

The routing loop first applies an immediate one-slot update, then schedules a full refresh in a microtask.

## **22.1 Immediate patch**

The immediate path:

1. Creates a master topology node for the mapped redirect endpoint.
2. Calls `topology.withMoved(slot, node)`.
3. Replaces `cluster.topology`.
4. Rebuilds only the affected compatibility slot.
5. Marks script state unloaded.
6. Invalidates Function state.
7. Emits `topology:moved`.

The supporting `withMoved()` operation:

* Copies the 16,384-entry topology slot array.
* Copies the node Map.
* Replaces one slot route.
* Preserves the current replica IDs for that slot.
* Increments generation by one.
* Sets `source` to `MOVED`.
* Preserves the current `complete` flag.
* Increments `coveredSlots` only if the slot was previously missing.
* Assigns a new creation timestamp.

## **22.2 Background full refresh**

After the immediate patch, the coordinator schedules:

```js
queueMicrotask(() => {
  this.refreshTopology({
    reason: 'MOVED',
  }).catch((error) => {
    this.emit('topology:error', error);
  });
});
```

The full refresh:

* Is not forced.
* Can join an already active refresh.
* Uses normal SHARDS/SLOTS selection.
* Rebuilds all compatibility slots on success.
* Emits the general `topology` event.
* Increments topology-refresh metrics.

## **22.3 Comparison**

| Behavior                   | Immediate `MOVED` patch | Full topology refresh                  |
| -------------------------- | ----------------------- | -------------------------------------- |
| Redis topology command     | None                    | SHARDS and possibly SLOTS              |
| Scope                      | One slot                | All parsed slots                       |
| Source                     | `MOVED`                 | `CLUSTER SHARDS` or `CLUSTER SLOTS`    |
| Generation                 | Previous generation + 1 | Generation calculated at refresh start |
| Compatibility rebuild      | One slot                | All 16,384 slots                       |
| Event                      | `topology:moved`        | `topology`                             |
| Refresh success metric     | No                      | Yes                                    |
| Parser coverage validation | No                      | Yes                                    |
| Registry pruning           | No                      | No                                     |

## **22.4 Concurrency implication**

Because the background MOVED refresh is not forced, it may adopt an already active refresh.

An overlapping full refresh can later replace the immediate one-slot patch with the topology it parsed. No stale-result guard compares its data against the redirect patch.

Subsequent Redis redirects can patch the slot again if necessary.

## **22.5 ASK does not patch topology**

An `ASK` redirection selects a temporary forced endpoint for that command attempt.

It does not call:

```txt
topology.withMoved()
```

and does not emit `topology:moved`.

Detailed redirection behavior belongs to Chapter 6.

---

# **23. Metrics and Observability**

## **23.1 Successful full refresh**

A successful refresh performs:

```txt
_metrics.topologyRefreshes += 1
```

It also records:

```txt
topology_refresh_total{outcome="success"}
topology_refresh_seconds
cluster:topology
```

The flight record contains:

```js
{
  reason: options.reason,
  topology: topology.snapshot(),
  shardsError: shardsError?.message,
}
```

## **23.2 Failed refresh**

A failed refresh performs:

```txt
_metrics.topologyFailures += 1
```

It records:

```txt
topology_refresh_total{outcome="error"}
cluster:topology-error
```

The failure record contains:

```js
{
  reason: options.reason,
  error: error?.message,
}
```

No refresh-duration observation is recorded in the catch path.

## **23.3 Fallback accounting**

A failed SHARDS attempt followed by successful SLOTS parsing counts as:

```txt
one successful topology refresh
zero failed topology refreshes
```

The earlier SHARDS message is retained in the successful flight record.

## **23.4 Exposure**

The internal counters are later exposed through:

```js
cluster.metrics()
```

alongside the current topology snapshot and observability metrics.

Full operational metric shapes are documented in Chapter 13.

---

# **24. Topology Error Inventory**

| Error / Code                                                                                                               | Origin                           | Trigger                                                                              | Delivery                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `CLUSTER SHARDS returned a non-array reply.` / `REDIS_CLUSTER_TOPOLOGY_INVALID`                                            | `ClusterTopology.fromShards()`   | Top-level SHARDS reply is not an array                                               | SHARDS fallback; public rejection only if later SLOTS path also fails for its own reason |
| `CLUSTER SLOTS returned a non-array reply.` / `REDIS_CLUSTER_TOPOLOGY_INVALID`                                             | `ClusterTopology.fromSlots()`    | Top-level SLOTS reply is not an array                                                | Rejected refresh Promise                                                                 |
| `Redis Cluster topology did not contain a usable master/slot mapping.` / `REDIS_CLUSTER_TOPOLOGY_UNUSABLE`                 | `ClusterTopology.assertUsable()` | Fewer than one covered slot or no nodes                                              | SHARDS fallback or rejected SLOTS path                                                   |
| `Redis Cluster topology covers <n>/16384 slots.` / `REDIS_CLUSTER_TOPOLOGY_INCOMPLETE`                                     | `ClusterTopology.assertUsable()` | Full coverage is required but not achieved                                           | SHARDS fallback or rejected SLOTS path                                                   |
| `Refusing to replace a complete Redis Cluster topology with an incomplete snapshot.` / `REDIS_CLUSTER_TOPOLOGY_REGRESSION` | `RedisCluster`                   | Complete-to-incomplete replacement without explicit permission                       | Rejected refresh Promise                                                                 |
| Endpoint errors / `REDIS_ENDPOINT_INVALID`                                                                                 | Endpoint utilities               | Announced or mapped endpoint cannot be normalized                                    | SHARDS fallback, SLOTS rejection, or delegated registry rejection                        |
| `Redis Cluster node registry is closed.` / `REDIS_CLUSTER_REGISTRY_CLOSED`                                                 | Node registry                    | Coordinator tries to acquire a client after registry closure                         | Rejected refresh Promise                                                                 |
| `Failed to connect to Redis Cluster node <id>: ...` / `REDIS_CLUSTER_NODE_CONNECT_FAILED`                                  | Node registry                    | Selected coordinator client cannot connect                                           | Rejected refresh Promise                                                                 |
| Redis error reply                                                                                                          | Redis server / node client       | Redis rejects `CLUSTER SHARDS` or `CLUSTER SLOTS`                                    | SHARDS fallback or final SLOTS rejection                                                 |
| Application listener error                                                                                                 | Application `topology` listener  | Listener throws                                                                      | Refresh rejects after topology may already be committed                                  |
| Native `TypeError`                                                                                                         | Runtime                          | Supplied `options.client` lacks `sendCommand()` or supporting hook has invalid shape | Rejected refresh Promise                                                                 |

> **Redis-controlled messages**
>
> Exact Redis server error messages are external behavior and may vary by Redis version, permissions, command support, and cluster state.

---

# **25. Manual Refresh Example**

## **Prerequisites**

* A reachable Redis Cluster.
* At least one valid startup endpoint.
* Node endpoints announced or mapped to addresses reachable by the application.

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

    preferClusterShards: true,
    requireFullCoverage: true,

    // Disable periodic refresh for this explicit operator-controlled example.
    topologyRefreshIntervalMs: 0,
  },
);

cluster.on('error', (error) => {
  console.error('Redis Cluster error:', error);
});

cluster.on('topology', (snapshot) => {
  console.log('Topology accepted:', {
    generation: snapshot.generation,
    source: snapshot.source,
    complete: snapshot.complete,
    coveredSlots: snapshot.coveredSlots,
    parserDiagnostics: snapshot.errors.length,
  });
});

cluster.on('topology:error', (error) => {
  console.error('Background topology refresh failed:', error);
});

try {
  // Performs the initial startup topology refresh.
  await cluster.connect();

  // Performs another full topology refresh and returns ClusterTopology.
  const topology = await cluster.refreshTopology({
    reason: 'operator-check',
  });

  console.log({
    generation: topology.generation,
    source: topology.source,
    complete: topology.complete,
    coveredSlots: topology.coveredSlots,
    masterCount: topology.masters().length,
    replicaCount: topology.replicas().length,
  });
} finally {
  await cluster.close({
    drain: false,
  });
}
```

## **Behavior**

| Layer               | Behavior                                                          |
| ------------------- | ----------------------------------------------------------------- |
| Initial `connect()` | Uses a startup-node client and performs a forced topology refresh |
| Explicit refresh    | Selects a coordinator client and performs SHARDS/SLOTS discovery  |
| Return              | Full `ClusterTopology` object                                     |
| `topology` event    | Receives a snapshot rather than the full slot table               |
| Cleanup             | Awaits coordinated registry shutdown                              |

The explicit refresh creates another generation even if the Redis topology did not change.

---

# **26. SLOTS-Only Discovery Example**

Use exact boolean `false` to skip `CLUSTER SHARDS`:

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
    preferClusterShards: false,
    requireFullCoverage: true,
  },
);

cluster.on('error', console.error);

try {
  await cluster.connect();

  console.log(cluster.topology.source);
  // 'CLUSTER SLOTS' after a successful startup refresh
} finally {
  await cluster.close({
    drain: false,
  });
}
```

This disables the SHARDS attempt. It does not change:

* Coverage validation.
* Endpoint mapping.
* Regression protection.
* Compatibility rebuilding.
* Periodic refresh behavior.

---

# **27. Idempotent Endpoint-Mapping Example**

```js
import { createCluster } from 'rawnode-redis/cluster';

const reachableEndpoints = new Map([
  ['10.0.0.11:6379', { host: 'redis-a.internal', port: 6379 }],
  ['10.0.0.12:6379', { host: 'redis-b.internal', port: 6379 }],
]);

function mapClusterEndpoint({ host, port }) {
  const key = `${host}:${port}`;

  // Already-mapped or unknown endpoints remain unchanged.
  return reachableEndpoints.get(key) || { host, port };
}

const cluster = createCluster(
  [
    { host: 'redis-a.internal', port: 6379 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
    mapEndpoint: mapClusterEndpoint,
  },
);

cluster.on('error', console.error);

try {
  await cluster.connect();

  const snapshot = cluster.topology.snapshot();

  for (const node of snapshot.nodes) {
    console.log({
      announced: node.announced,
      reachable: node.endpoint,
    });
  }
} finally {
  await cluster.close({
    drain: false,
  });
}
```

The mapper deliberately returns an unchanged endpoint when no translation applies, making repeated application stable.

---

# **28. Operational Guidance**

## **28.1 Keep full coverage enabled unless partial routing is intentional**

The default:

```js
requireFullCoverage: true
```

prevents readiness from being based on a topology that lacks routes for some slots.

When partial topology is accepted, commands targeting missing slots can later fail with:

```txt
REDIS_CLUSTER_SLOT_UNMAPPED
```

## **28.2 Treat `complete` as coverage, not overall health**

A complete topology means all 16,384 indexes have route records.

It does not prove:

* Every master is reachable.
* Every replica is current.
* Every node client is connected.
* The topology has no parser diagnostics.
* The topology is fresh.
* The cluster is free of migration or failover activity.

## **28.3 Catch explicit refresh failures**

`topology:error` is primarily a background-refresh event.

Always handle the rejection from direct calls:

```js
await cluster.refreshTopology().catch(handleRefreshError);
```

## **28.4 Avoid unnecessary forced refreshes**

Normal calls already deduplicate active work.

`force: true` introduces:

* Concurrent Redis topology commands.
* Last-completion-wins assignment.
* Possible duplicate generation numbers.
* Lifecycle status ambiguity.
* Repeated manager invalidation and event delivery.

## **28.5 Make topology listeners non-throwing**

A listener exception can reject a committed refresh and produce both success and failure accounting.

Keep business logic outside the synchronous listener path or catch its errors locally.

## **28.6 Make endpoint mapping deterministic and idempotent**

The mapper participates in both topology construction and later node-client acquisition.

Avoid transformations based on:

* Invocation count.
* Random choices.
* Mutable round-robin state.
* One-time string replacement that changes again on a second call.

## **28.7 Do not use compatibility pointers for coverage checks**

A `null` value in:

```js
cluster.slots[n]
```

does not necessarily mean the topology lacks that slot. It can mean the master client has not yet been created.

Check:

```js
cluster.topology.route(n)
```

for route presence.

## **28.8 Inspect parser diagnostics**

When partial or imperfect replies are accepted, inspect:

```js
cluster.topology.errors
```

or:

```js
cluster.topology.snapshot().errors
```

The diagnostics identify skipped malformed shards or ranges.

## **28.9 Do not expect refresh to prune node clients**

Topology refresh replaces routing data but leaves existing registry clients under registry ownership.

Resource removal occurs through separate registry lifecycle paths and cluster shutdown.

---

# **29. Confirmed Limitations**

| Limitation                                                   | Source-grounded behavior                                                    |
| ------------------------------------------------------------ | --------------------------------------------------------------------------- |
| No refresh-specific timeout                                  | `refreshTopology()` does not accept or forward a topology timeout option    |
| No refresh cancellation                                      | No `AbortSignal` is consumed by topology discovery                          |
| Broad SHARDS fallback                                        | Every SHARDS-path error triggers SLOTS, not only unsupported-command errors |
| No composite fallback error                                  | A final SLOTS failure does not publicly include the earlier SHARDS error    |
| One coordinator per refresh                                  | Ordinary refresh does not try all masters or all startup nodes              |
| No topology diff suppression                                 | Identical replies still create a new generation and emit `topology`         |
| No stale-result guard                                        | Overlapping forced refreshes can overwrite each other by completion order   |
| No forced-refresh serialization                              | `force` bypasses the in-flight Promise                                      |
| No globally unique generation under overlap                  | Concurrent tasks can calculate the same generation                          |
| No post-commit rollback                                      | A later hook or listener failure can reject after topology assignment       |
| No registry pruning                                          | Nodes absent from the new topology are not removed here                     |
| No eager client creation                                     | Discovered nodes are not all connected during refresh                       |
| Compatibility slots can be `null`                            | Entries depend on existing registry clients, not just topology coverage     |
| Full rebuild visits all slots                                | A successful full refresh rebuilds all 16,384 compatibility entries         |
| Completeness is coverage-only                                | It does not establish node health, freshness, or connectivity               |
| Parser diagnostics may coexist with success                  | Invalid reply entries can be skipped when enough usable coverage remains    |
| Overlaps are not explicitly rejected                         | Later parsed ranges overwrite earlier slot assignments                      |
| Odd SHARDS slot value is ignored                             | Only complete start/end pairs are processed                                 |
| No periodic backoff                                          | A failed interval refresh waits for the next normal interval tick           |
| Existing timer is not reconfigured                           | Mutating the interval option does not reschedule it                         |
| Background READONLY/CLUSTERDOWN refresh errors are discarded | That best-effort path catches without emitting `topology:error`             |
| MOVED patch is not a full validation                         | It updates one slot before later SHARDS/SLOTS discovery                     |
| ASK does not update topology                                 | ASK remains a temporary command-routing path                                |
| No benchmark result                                          | This module establishes mechanisms, not measured refresh performance        |

> No benchmark result is established by this module. Measure topology-refresh cost, routed-command latency, redirect frequency, replica-read behavior, pipeline fan-out, node-connection pressure, allocations, and event-loop delay in the deployment environment.

---

# **30. Chapter Summary**

Topology discovery converts one reachable Redis node into a complete routing model for the cluster.

The normal sequence is:

```txt
select coordinator client
        │
        ▼
attempt CLUSTER SHARDS
        │
        ├─ accepted ─────────────┐
        │                        │
        └─ any error             │
                │                │
                ▼                │
          CLUSTER SLOTS          │
                │                │
                └───────┬────────┘
                        ▼
               parse 16,384 slots
                        │
               validate usability
                        │
               validate full coverage
                        │
              protect against regression
                        │
                 install topology
                        │
         rebuild compatibility client pointers
                        │
         invalidate script and Function state
                        │
            metrics, diagnostics, event
```

The defining rules are:

* `CLUSTER SHARDS` is attempted unless preference is exactly `false`.
* Any SHARDS-path error causes a SLOTS fallback.
* Full coverage is required by default.
* Partial topology still needs at least one slot and one node.
* Complete-to-incomplete replacement is rejected unless explicitly enabled.
* Announced endpoints pass through the configured mapper.
* A successful refresh returns the full `ClusterTopology`.
* The `topology` event receives a snapshot without the full slot table.
* Compatibility slot entries contain existing master clients, not route records.
* Normal refreshes deduplicate; forced refreshes may overlap.
* A successful refresh does not eagerly connect every node or prune old registry clients.
* `MOVED` performs an immediate one-slot patch before a background full refresh.
* Explicit refresh failures reject the caller; only wrapped background paths emit `topology:error`.

Reply: “Begin Chapter 5” to continue.
