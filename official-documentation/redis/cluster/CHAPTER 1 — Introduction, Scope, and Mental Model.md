# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**

## **CHAPTER 1 — Introduction, Scope, and Mental Model**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`
> Supporting current modules: `src/redis/index.js`, `src/redis/topology/ClusterTopology.js`, `src/redis/topology/ClusterNodeRegistry.js`, `src/redis/topology/Endpoint.js`, `package.json`
> Source status: Current source verified for this chapter. 
>
> Introduction pattern: Problem-first structure requested for Chapter 1. 

# **1. Introduction**

`src/redis/skins/cluster/index.js` defines RawNode Redis’s high-level **Redis Cluster coordinator**. Its primary export, `RedisCluster`, sits between application calls and a dynamically managed collection of per-node standalone Redis clients. It normalizes startup nodes, discovers cluster topology, maps commands to slots and nodes, applies read policies, handles `MOVED` and `ASK` redirections, coordinates permitted transient retries, partitions pipelines, exposes cross-slot helpers, manages regular and sharded Pub/Sub placement, and coordinates cluster-wide diagnostics and shutdown. 

`RedisCluster` is not a single Redis connection. Its public `connection` getter deliberately returns `null`. Actual node clients are acquired and retained through `ClusterNodeRegistry`, which creates standalone clients for discovered endpoints as they are needed.

| Classification                    | Status                                                                     |
| --------------------------------- | -------------------------------------------------------------------------- |
| RawNode Redis layer               | Cluster coordination and topology routing                                  |
| Main abstraction                  | `RedisCluster`                                                             |
| Connection model                  | Multiple per-node standalone clients owned through `ClusterNodeRegistry`   |
| Package reachability              | Available through the package root and the `rawnode-redis/cluster` subpath |
| Direct Node.js bases              | `EventEmitter`, `Buffer`                                                   |
| Initial lifecycle state           | `status === 'wait'`, `ready === false`, `topology === null`                |
| Stable single-connection property | None; `connection` always returns `null`                                   |
| Cluster slot count                | 16,384                                                                     |
| Sentinel behavior                 | ❌ Not implemented by this coordinator                                      |
| Standalone behavior               | Delegated to clients created by `ClusterNodeRegistry`                      |

---

# **2. What Problem Does `RedisCluster` Solve?**

A Redis Cluster cannot be treated as one permanent host with one permanent connection. Keys belong to one of 16,384 slots, slots are assigned to masters, replicas may be available for reads, topology can change, and Redis may redirect commands while slots move between nodes.

Without a cluster coordinator, application code would need to discover the topology, calculate slots, maintain clients for multiple endpoints, choose the correct node for every command, process redirections, and shut down all resulting resources itself.

## **✔ Challenge 1 — A Redis Cluster is a changing topology, not a fixed endpoint**

A startup node is only an entry point. It may not own the key being accessed, and the initial node list does not describe every current master, replica, or slot assignment.

The application therefore needs to:

* Try available startup nodes.
* Obtain a usable topology.
* Track all discovered nodes.
* Refresh the topology over time.
* React when Redis reports a new slot owner.

## **✔ Challenge 2 — Every keyed command must reach the correct slot owner**

A command’s routing destination depends on its Redis key or keys. The coordinator must derive or receive a routing key, calculate the corresponding cluster slot, find that slot’s route, and select an appropriate master or replica.

This becomes more complex for:

* Commands whose keys are not obvious from a fixed argument position.
* Commands without a determinable slot.
* Commands with multiple keys.
* Explicit route overrides.
* Read-only commands that may use replicas.

## **✔ Challenge 3 — Topology can change between discovery and execution**

Even a recently discovered topology can be stale by the time a command reaches Redis.

Redis may respond with:

* `MOVED`, indicating a new slot owner.
* `ASK`, indicating a temporary migration destination.
* `TRYAGAIN`, `CLUSTERDOWN`, `LOADING`, or `READONLY`, which may permit a retry depending on command metadata.

Handling these responses requires more than resending the command blindly. `ASK`, for example, requires `ASKING` and the original command to use the same leased connection.

## **✔ Challenge 4 — Multiple nodes require explicit connection ownership**

A cluster-aware client may need connections to several masters, replicas, topology endpoints, blocking-command clients, transaction clients, Pub/Sub clients, and other dedicated roles.

A single `socket` or `connection` property cannot accurately represent this resource model.

## **✔ Challenge 5 — Pipelines and selected multi-key operations may span nodes**

Commands in one logical pipeline may route to different endpoints. Results still need to be returned in the same order as the original commands.

Likewise, operations such as cross-slot `MGET`, `EXISTS`, `DEL`, or `UNLINK` require decomposition into per-node operations when ordinary Redis Cluster multi-key execution cannot use one slot.

## **✔ Challenge 6 — Regular and sharded Pub/Sub use different placement models**

Regular channel and pattern subscriptions in this module use one coordinator client. Sharded subscriptions calculate each channel’s slot and group channels by the responsible master.

The coordinator must expose one aggregate cleanup handle even when several underlying subscription handles exist.

## **✔ Challenge 7 — Operators need a cluster-level operational view**

Monitoring one node is not enough to describe the coordinator’s state. Applications need cluster-level information about:

* Current readiness and status.
* Topology age and completeness.
* Redirect and retry counts.
* Registry state.
* Recent diagnostic records.
* Graceful multi-client shutdown.

---

## **How `RedisCluster` Addresses These Problems**

### **✓ Topology discovery with fallback**

The coordinator attempts `CLUSTER SHARDS` when `preferClusterShards !== false`. If that attempt does not produce a topology, it sends `CLUSTER SLOTS`.

A successful reply is delegated to `ClusterTopology.fromShards()` or `ClusterTopology.fromSlots()`.

### **✓ Slot-aware command routing**

`sendCommand()`:

1. Validates that the command is a non-empty array.
2. Obtains command metadata.
3. Uses `options.routeBy`, then `options.routeKey`, when explicitly supplied.
4. Otherwise delegates command-slot discovery to `getCommandSlot()`.
5. Selects a master or eligible replica.
6. Acquires the corresponding standalone client from the registry.
7. Executes the command through that client.

### **✓ Redirection-aware retries**

For `MOVED`, the coordinator:

* Maps the announced endpoint.
* Immediately patches the affected slot.
* Invalidates script/function state.
* Emits `topology:moved`.
* Schedules a full topology refresh.
* Retries against the redirected endpoint.

For `ASK`, it:

* Acquires an exclusive `transaction` role on the redirected client.
* Sends `ASKING`.
* Sends the original command through the same leased client.
* Releases the lease through the delegated role handler.

### **✓ Controlled transient retry coordination**

The coordinator recognizes messages beginning with:

```txt
TRYAGAIN
CLUSTERDOWN
LOADING
READONLY
```

A retry occurs only when:

* The transient retry count is below `maxTransientRetries`.
* `canRetryAfter(error, metadata)` permits the retry.

The coordinator does not assume that every command is safe to retry.

### **✓ Per-endpoint fan-out with ordered reconstruction**

Cluster pipelines are partitioned by selected endpoint. Endpoint groups execute concurrently, and their replies are restored to the indexes of the original command array.

Cross-slot helpers similarly group keys by endpoint and reconstruct or aggregate their results.

### **✓ Registry-owned node clients**

`ClusterNodeRegistry` owns the map of per-endpoint clients. `RedisCluster` asks the registry for the appropriate node client instead of exposing one misleading primary connection.

### **✓ Cluster-level observability and cleanup**

The coordinator exposes:

* `metrics()`
* `snapshot()`
* `health()`
* `prometheus()`
* `diagnostics()`
* `drain()`
* `close()`
* `quit()`
* `disconnect()`
* `destroy()`

These methods operate at the coordinator level while delegating node-specific work to the registry and standalone clients. 

---

# **3. Scope and Responsibility Boundary**

`RedisCluster` owns coordination. It does not reimplement every Redis transport, parsing, topology, transaction, script, stream, or codec concern internally.

| Responsibility                      | `RedisCluster` role                                     | Delegated module                                  |
| ----------------------------------- | ------------------------------------------------------- | ------------------------------------------------- |
| Startup-node normalization          | Performs local normalization through `normalizeNodes()` | None                                              |
| Slot calculation                    | Calls the calculator                                    | `src/redis/utils/crc16.js`                        |
| Command key/slot discovery          | Requests a command slot                                 | `src/redis/utils/keyspec.js`                      |
| Read-only and retry classification  | Requests command metadata and retry eligibility         | `src/redis/commands/metadata.js`                  |
| Generated convenience methods       | Installs methods on `RedisCluster` at module load       | `src/redis/commands/methods.js`                   |
| Topology parsing and representation | Selects SHARDS/SLOTS parser and stores the result       | `src/redis/topology/ClusterTopology.js`           |
| Per-node client ownership           | Creates and queries a registry                          | `src/redis/topology/ClusterNodeRegistry.js`       |
| Endpoint identity and redirects     | Calls endpoint helpers                                  | `src/redis/topology/Endpoint.js`                  |
| Actual command transport            | Acquires and calls standalone clients                   | `src/redis/client.js` through the registry        |
| Transactions                        | Returns a transaction chain                             | `src/redis/skins/fluent/transaction.js`           |
| Scripts                             | Constructs and invalidates a manager                    | `src/redis/utils/scripts.js`                      |
| Streams                             | Constructs a manager and stops consumers during close   | `src/redis/utils/streams.js`                      |
| Redis Functions                     | Constructs, invalidates, and closes a manager           | `src/redis/features/functions/FunctionManager.js` |
| Distributed primitives              | Constructs and delegates to a primitives object         | `src/redis/features/primitives/index.js`          |
| Higher-level stream features        | Constructs an enterprise-stream wrapper                 | `src/redis/features/streams/EnterpriseStreams.js` |
| Namespaces and codecs               | Returns wrappers                                        | `src/redis/features/codecs/index.js`              |
| Metrics and diagnostics             | Constructs and calls an observability object            | `src/redis/observability/index.js`                |

> **Responsibility boundary**
>
> This documentation set explains how `RedisCluster` constructs, invokes, returns, invalidates, or closes these supporting objects. Their complete standalone APIs belong in their own module documentation.

---

# **4. Who Should Use `RedisCluster`?**

## **Use `RedisCluster` when**

* The Redis deployment is operating in Redis Cluster mode.
* Commands must be routed according to the cluster’s 16,384-slot topology.
* More than one startup node should be available for initial discovery.
* The application needs `MOVED` and `ASK` handling.
* Read-only commands may be routed to eligible replicas under an explicit read policy.
* Pipelines may contain commands for different cluster nodes.
* Selected operations need explicit cross-slot decomposition.
* Sharded Pub/Sub channels need slot-aware grouping.
* Dedicated transaction, blocking, monitor, or topology roles are needed.
* Cluster-wide metrics, health, diagnostics, and cleanup are required.

## **Do not use `RedisCluster` when**

* The deployment is a standalone Redis server.
* The deployment uses Redis Sentinel rather than Redis Cluster.
* The caller needs direct ownership of one low-level TCP connection.
* The operation requires atomicity across different cluster slots.
* The application expects `nearest-replica` or `latency-aware` to perform measured network-latency selection.
* The application expects regular Pub/Sub subscriptions to be automatically duplicated across every cluster node.
* The caller intends to use `_`-prefixed methods as stable APIs.
* The caller expects `disconnect()` or `destroy()` to wait until cleanup finishes.

> **Important**
>
> `RedisCluster` reports `standalone: false`, `cluster: true`, and `sentinel: false` from `capabilities()`. Those values describe this coordinator’s declared mode; they are not a live server-topology probe.

---

# **5. Documentation Set Table of Contents**

The complete module documentation is organized into the following source-focused chapters. 

1. **Introduction, Scope, and Mental Model**
2. **Construction, Startup-Node Normalization, Options, and Owned Resources**
3. **Connection Lifecycle, Seed Discovery, Readiness, and State**
4. **Topology Discovery: `CLUSTER SHARDS`, `CLUSTER SLOTS`, Coverage, and Refresh**
5. **Slot Calculation, Key Extraction, Command Metadata, and Node Selection**
6. **MOVED, ASK, Transient Errors, Retry Safety, and Route History**
7. **Read Policies, Masters, Replicas, and Coordinator Selection**
8. **Pipelines, Generated Command Methods, and Transactions**
9. **Cross-Slot Scatter Operations and Ordered Result Reconstruction**
10. **Dedicated Connection Roles and Per-Node Iteration**
11. **Regular Pub/Sub, Sharded Pub/Sub, Publishing, and Subscription Handles**
12. **Scripts, Functions, Streams, Primitives, Namespaces, and Codecs**
13. **Capabilities, Metrics, Snapshots, Health, Diagnostics, and Prometheus**
14. **Drain, Close, Quit, Disconnect, Destroy, and Registry Cleanup**
15. **Performance Characteristics and Production Tuning**
16. **Security, Endpoint Mapping, Command Policy, and Runtime Compatibility**
17. **Production Recipes**
18. **Troubleshooting**
19. **FAQ and Reference Appendix**

---

# **6. Public Surface Overview**

## **6.1 Module and Package Exports**

The module defines four exports:

```js
export class RedisCluster
export default RedisCluster
export { ClusterTopology }
export function createCluster(nodes, options = {})
```

Current package metadata maps the `rawnode-redis/cluster` subpath directly to this module. The package root also exposes `RedisCluster`, while its root-level `createCluster()` is a separately defined factory that performs package-entry normalization before constructing the coordinator. 

| Export                          | Type            | Purpose                                    | Package reachability                     | Classification                |
| ------------------------------- | --------------- | ------------------------------------------ | ---------------------------------------- | ----------------------------- |
| `RedisCluster`                  | Class           | Cluster coordinator                        | Package root and `rawnode-redis/cluster` | Package-public export         |
| `default`                       | Class alias     | Default export of `RedisCluster`           | `rawnode-redis/cluster`                  | Package-public subpath export |
| `ClusterTopology`               | Class re-export | Topology representation                    | Package root and `rawnode-redis/cluster` | Package-public re-export      |
| `createCluster(nodes, options)` | Factory         | Returns `new RedisCluster(nodes, options)` | `rawnode-redis/cluster`                  | Package-public subpath export |

> **Factory distinction**
>
> `createCluster()` in this target module directly invokes `new RedisCluster(nodes, options)`. The package-root factory in `src/redis/index.js` is a separate function with additional seed normalization. They should not be treated as the same implementation.

---

## **6.2 Visible Properties and Getters**

| Property / Getter   | Initial or computed value             | Purpose                                          | Stability                                    |                         |               |
| ------------------- | ------------------------------------- | ------------------------------------------------ | -------------------------------------------- | ----------------------- | ------------- |
| `startupNodes`      | Normalized startup-node array         | Seed discovery input                             | Visible operational state                    |                         |               |
| `options`           | Defaults merged with supplied options | Coordinator configuration                        | Visible; mutation is not established as safe |                         |               |
| `status`            | `'wait'`                              | Lifecycle status                                 | Public operational state                     |                         |               |
| `ready`             | `false`                               | Readiness flag                                   | Public operational state                     |                         |               |
| `topology`          | `null` until discovery                | Current `ClusterTopology`                        | Public operational state                     |                         |               |
| `registry`          | New `ClusterNodeRegistry`             | Per-node client owner                            | Visible but coupled to internals             |                         |               |
| `nodes`             | `registry.clients`                    | Compatibility client map                         | Compatibility-visible                        |                         |               |
| `slots`             | Array of 16,384 `null` entries        | Compatibility client-pointer array               | Compatibility-visible                        |                         |               |
| `scripts`           | New `ScriptManager`                   | Script integration                               | Public manager exposure                      |                         |               |
| `streams`           | New `StreamManager`                   | Stream integration                               | Public manager exposure                      |                         |               |
| `functions`         | New `FunctionManager`                 | Redis Functions integration                      | Public manager exposure                      |                         |               |
| `primitives`        | New `RedisPrimitives`                 | Primitive helpers                                | Public manager exposure                      |                         |               |
| `enterpriseStreams` | New `EnterpriseStreams`               | Higher-level stream integration                  | Public manager exposure                      |                         |               |
| `connection`        | Always `null`                         | Signals that no single cluster connection exists | Public getter                                |                         |               |
| `protocol`          | `options.protocol                     |                                                  | 2`                                           | Reported protocol value | Public getter |

### **Compatibility properties are not topology objects**

`nodes` and `slots` have compatibility roles:

* `nodes` is the registry’s live client map.
* `slots` is a 16,384-entry array of client pointers or `null`.
* `slots[slot]` is not the full slot-route record.
* A slot entry may remain `null` until a corresponding client already exists in the registry.

Use `topology` for cluster route information rather than treating `slots` as the canonical topology model.

---

## **6.3 Public Instance Method Families**

| Family                            | Public methods                                                                                     |
| --------------------------------- | -------------------------------------------------------------------------------------------------- |
| State inspection                  | `isReady()`, `isConnecting()`, `isClosed()`                                                        |
| Connection and topology           | `connect()`, `connectAsync()`, `refreshTopology()`                                                 |
| Routed commands                   | `sendCommand()`, `sendCommandToKey()`                                                              |
| Pipelines                         | `pipeline()`                                                                                       |
| Transactions                      | `multi()`, `transaction()`, `tx()`                                                                 |
| Dedicated roles                   | `acquireRole()`, `withRole()`                                                                      |
| Node iteration                    | `forEachNode()`                                                                                    |
| Cross-slot grouping and execution | `scatter()`, `mgetAcrossSlots()`, `existsAcrossSlots()`, `delAcrossSlots()`, `unlinkAcrossSlots()` |
| Regular Pub/Sub                   | `subscribe()`, `psubscribe()`, `subscribeJSON()`, `psubscribeJSON()`                               |
| Sharded Pub/Sub                   | `ssubscribe()`, `ssubscribeJSON()`                                                                 |
| Publishing                        | `publish()`, `spublish()`                                                                          |
| Wrappers                          | `namespace()`, `withCodec()`                                                                       |
| Primitive delegation              | `lock()`, `rateLimit()`, `idempotent()`                                                            |
| Operations                        | `capabilities()`, `metrics()`, `snapshot()`, `health()`, `prometheus()`, `diagnostics()`           |
| Cleanup                           | `drain()`, `close()`, `quit()`, `disconnect()`, `destroy()`                                        |

The module also calls:

```js
installCommandMethods(RedisCluster);
```

This installs generated runtime command methods at module load.

> **Generated runtime API**
>
> The generated method list must be derived from the current `src/redis/commands/methods.js`. No convenience command is inferred merely because an equivalent Redis command exists.

---

## **6.4 Public-by-Return Surfaces**

Several public methods return objects or callable controllers whose APIs are separate from the cluster instance itself.

| Origin                                                               | Returned surface                                    |
| -------------------------------------------------------------------- | --------------------------------------------------- |
| `pipeline()` without a command array                                 | Non-thenable Proxy pipeline builder                 |
| `multi()`, `transaction()`, `tx()`                                   | `TransactionChain`                                  |
| `acquireRole()`                                                      | Delegated role lease                                |
| `subscribe()` family                                                 | Aggregate callable subscription handle              |
| `namespace()`                                                        | `RedisNamespaceClient`                              |
| `withCodec()`                                                        | `RedisCodecClient`                                  |
| `diagnostics()`                                                      | Object with `recent()`, `snapshot()`, and `clear()` |
| `scatter()`                                                          | `{ list, groups }` grouping structure               |
| `scripts`, `streams`, `functions`, `primitives`, `enterpriseStreams` | Constructed manager or wrapper instances            |

These surfaces require their own return-shape documentation because they are used through values returned or exposed by `RedisCluster`.

---

## **6.5 Internal Machinery**

The following methods are implementation details and are not documented as stable public APIs:

```txt
_connectFromSeeds()
_doRefresh()
_executeRouted()
_selectNode()
_applyMoved()
_pipelineBuilder()
_countAcrossSlots()
_coordinatorClient()
_rebuildCompatibilitySlots()
_scheduleRefresh()
_forwardRegistryEvents()
_emitError()
```

Likewise, fields such as `_connectPromise`, `_refreshPromise`, `_refreshTimer`, `_roundRobin`, `_closed`, `_metrics`, and `_observability` are internal state.

---

# **7. Mental Model**

The most important mental model is:

> `RedisCluster` is a routing and lifecycle coordinator over a registry of standalone clients.

It is not a transport replacement. It decides **which** client should handle work and coordinates what happens when that decision becomes stale.

```txt
Application
    │
    │ public RedisCluster API
    ▼
┌──────────────────────────────────────────────┐
│ RedisCluster                                 │
│                                              │
│ • startup-node coordination                  │
│ • topology refresh                           │
│ • slot and read-policy routing               │
│ • MOVED / ASK handling                       │
│ • transient retry coordination               │
│ • pipeline and cross-slot grouping           │
│ • Pub/Sub placement                          │
│ • metrics, health, and shutdown              │
└───────────────────┬──────────────────────────┘
                    │
          topology route / endpoint
                    │
                    ▼
┌──────────────────────────────────────────────┐
│ ClusterNodeRegistry                          │
│                                              │
│ endpoint A ─► standalone client A            │
│ endpoint B ─► standalone client B            │
│ endpoint C ─► standalone client C            │
└───────┬────────────────┬────────────────┬─────┘
        │                │                │
        ▼                ▼                ▼
 Redis master A    Redis master B    Redis replica C
```

## **7.1 Core Concepts**

| Concept                  | Meaning in this coordinator                                                     |
| ------------------------ | ------------------------------------------------------------------------------- |
| Startup node             | A configured seed used to begin topology discovery                              |
| Topology node            | A master or replica represented by `ClusterTopology`                            |
| Slot route               | The master ID and replica IDs associated with one slot                          |
| Registry client          | A standalone client associated with a mapped endpoint                           |
| Coordinator client       | A selected master client, or a startup-node client before masters are available |
| Compatibility slot entry | A client pointer for a slot’s master, or `null`                                 |
| Forced endpoint          | A temporary routing destination created after `MOVED` or `ASK`                  |
| Read policy              | A selection rule applied only when metadata identifies a command as read-only   |
| Route history            | Internal attempt records attached to a terminal wrapped command error           |

## **7.2 Topology and Connections Are Different State**

`this.topology` describes where commands should go.

`this.registry` owns or locates the clients capable of sending them.

A topology may contain nodes for which no client has yet been created. Conversely, the registry may retain a client that is no longer the preferred owner of a slot until registry cleanup removes or closes it.

## **7.3 Startup Nodes Are Not Permanent Command Owners**

Seeds are attempted sequentially during connection. The first seed that can provide a usable topology allows the coordinator to become ready.

After topology discovery, commands route using the topology rather than remaining pinned to that successful seed.

## **7.4 No Single Primary Connection**

The following is always true:

```js
cluster.connection === null
```

Consumers needing per-node access should use supported coordinator methods such as:

* `forEachNode()`
* `acquireRole()`
* `withRole()`

Direct registry manipulation couples application code to internal resource ownership.

---

# **8. Resources Created by the Constructor**

The constructor creates coordinator state immediately. Actual node clients are created by the registry when seed discovery or command routing asks for an endpoint.

| Resource                   | Constructor result                                                             | Ownership and lifecycle                                              |      |                                                                         |
| -------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------- | ---- | ----------------------------------------------------------------------- |
| Normalized startup nodes   | `this.startupNodes`                                                            | Retained for seed probing and coordinator fallback                   |      |                                                                         |
| Effective options          | `this.options`                                                                 | Retained for the coordinator lifetime                                |      |                                                                         |
| Lifecycle state            | `status = 'wait'`, `ready = false`, `topology = null`                          | Mutated by connect, refresh, and close operations                    |      |                                                                         |
| Node registry              | New `ClusterNodeRegistry`                                                      | Closed by `close()`                                                  |      |                                                                         |
| Compatibility node map     | `this.nodes = this.registry.clients`                                           | Same map object as the registry’s client map                         |      |                                                                         |
| Compatibility slot array   | `new Array(16_384).fill(null)`                                                 | Rebuilt after topology changes                                       |      |                                                                         |
| Connection coordination    | `_connectPromise = null`                                                       | Deduplicates active `connect()` calls                                |      |                                                                         |
| Refresh coordination       | `_refreshPromise = null`                                                       | Deduplicates non-forced refreshes                                    |      |                                                                         |
| Refresh timer field        | `_refreshTimer = null`                                                         | May later hold the periodic refresh interval                         |      |                                                                         |
| Round-robin cursor         | `_roundRobin = 0`                                                              | Shared by slotless master and eligible replica selection             |      |                                                                         |
| Closed flag                | `_closed = false`                                                              | Set during shutdown                                                  |      |                                                                         |
| Observability object       | New `RedisObservability`                                                       | Enabled unless `observability.enabled === false`                     |      |                                                                         |
| Coordinator counters       | Commands, errors, redirects, retries, refreshes, pipelines, scatter operations | Exposed through `metrics()`                                          |      |                                                                         |
| Script manager             | New `ScriptManager(this, options.scripts                                       |                                                                      | {})` | Marked unloaded after topology changes                                  |
| Stream manager             | New `StreamManager(this, options.streams                                       |                                                                      | {})` | Its consumers are stopped during `close()`                              |
| Function manager           | New `FunctionManager(this, options.functions                                   |                                                                      | {})` | Invalidated after topology changes; `close()` is called during shutdown |
| Primitive manager          | New `RedisPrimitives(this, options.primitives                                  |                                                                      | {})` | Delegation surface                                                      |
| Enterprise stream wrapper  | New `EnterpriseStreams(this, this.streams)`                                    | Wraps the cluster and stream manager                                 |      |                                                                         |
| Registry event forwarding  | Listeners for node errors, disconnects, and reconnecting states                | Forwarded onto the cluster instance                                  |      |                                                                         |
| Optional auto-connect task | A `queueMicrotask()` callback                                                  | Scheduled unless auto-connect is disabled or lazy connect is enabled |      |                                                                         |

### **Registry construction**

The registry receives:

```js
{
  ...options,
  clientOptions: {
    ...options,
    driver: 'standalone'
  },
  mapEndpoint: options.mapEndpoint || options.cluster?.mapEndpoint
}
```

This establishes an important ownership rule:

> The cluster coordinator selects nodes, while the registry creates and manages standalone clients for those nodes.

### **No complete socket set is allocated synchronously**

The constructor itself does not eagerly establish one connection for every possible cluster node.

However, unless either condition is true:

```js
options.autoConnect === false
options.lazyConnect === true
```

the constructor schedules `connect()` in a microtask. Seed-client creation may therefore begin immediately after the current synchronous call stack completes. 

---

# **9. Startup and Topology Flow**

```txt
new RedisCluster(startupNodes, options)
              │
              ├─► normalizeNodes(startupNodes)
              │
              ├─► create ClusterNodeRegistry
              │
              ├─► create managers and observability
              │
              └─► optionally queueMicrotask(connect)
                              │
                              ▼
                    try startup seeds
                       sequentially
                              │
                              ▼
          registry.getByEndpoint(seed, { role: 'topology' })
                              │
                              ▼
              send CLUSTER SHARDS when preferred
                              │
                  success ────┴──── error
                     │                 │
                     │                 ▼
                     │         send CLUSTER SLOTS
                     │                 │
                     └────────┬────────┘
                              ▼
                     construct ClusterTopology
                              │
                 ┌────────────┴────────────┐
                 │                         │
          reject unusable or       accept topology
          disallowed regression            │
                                           ▼
                             rebuild compatibility slots
                                           │
                             invalidate script/function state
                                           │
                                  emit topology event
                                           │
                                           ▼
                                  ready = true
                                  status = 'ready'
                                           │
                                   emit ready event
                                           │
                              schedule periodic refresh
```

## **9.1 Seed behavior**

Startup seeds are attempted one at a time in normalized order.

For each seed:

1. The registry is asked for a topology-role client.
2. A forced topology refresh is attempted.
3. On success, the coordinator becomes ready.
4. On failure, `seed:error` is emitted and the next seed is tried.

If all seeds fail:

* `status` becomes `'closed'`.
* `connect()` rejects with `REDIS_CLUSTER_SEEDS_UNREACHABLE`.
* Error details contain the attempted seed identifiers and error messages.

## **9.2 Topology command order**

| Layer                  | Behavior                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------ |
| RawNode Redis sends    | `CLUSTER SHARDS` when preferred; otherwise or after failure, `CLUSTER SLOTS`         |
| Redis normally replies | ⚠️ External Redis behavior: a topology description or an error                       |
| `ClusterTopology` does | Parses and validates the supplied topology reply                                     |
| `RedisCluster` stores  | The topology object, compatibility slot pointers, metrics, and observability records |

## **9.3 Refresh behavior**

A successful refresh:

* Replaces `this.topology`.
* Rebuilds the compatibility slot array.
* Calls `scripts.markUnloaded()` when available.
* Calls `functions.invalidate()` when available.
* Increments topology-refresh metrics.
* Records observability data.
* Emits `topology`.
* Restores `status` to `'ready'` when the cluster was already ready.

The periodic interval is created only after successful startup. Its timer is unreferenced when the runtime supports `unref()`.

---

# **10. Command-Routing Flow**

```txt
sendCommand(args, options)
          │
          ├─► validate non-empty command array
          │
          ├─► connect when not ready
          │
          ├─► getCommandMetadata(args)
          │
          ├─► options.routeBy ?? options.routeKey
          │          │
          │          ├─ supplied ─► calculateSlot(explicitKey)
          │          │
          │          └─ absent ───► getCommandSlot(args, policy)
          │
          ▼
_selectNode(slot, metadata, readPolicy)
          │
          ├─ slot undefined ─► round-robin known master
          │
          ├─ write/non-read-only ─► slot master
          │
          └─ allowed read policy ─► eligible replica or master fallback
          │
          ▼
ClusterNodeRegistry.get(node)
          │
          ▼
per-node standalone client.sendCommand(args)
          │
          ├─ success ─► pass reply through
          │
          ├─ MOVED
          │      ├─ map redirected endpoint
          │      ├─ patch slot immediately
          │      ├─ schedule full refresh
          │      └─ retry forced endpoint
          │
          ├─ ASK
          │      ├─ acquire exclusive transaction role
          │      ├─ send ASKING
          │      └─ send original command on same client
          │
          ├─ permitted transient
          │      ├─ optional topology refresh
          │      ├─ exponential delay
          │      └─ retry
          │
          └─ terminal error
                 ├─ wrap error
                 ├─ attach routeHistory
                 ├─ set retryable = false
                 └─ reject
```

## **10.1 Explicit routing precedence**

For `sendCommand()`:

```js
const explicitKey = options.routeBy ?? options.routeKey;
```

Therefore:

1. `routeBy` has precedence when it is not `null` or `undefined`.
2. `routeKey` is consulted second.
3. Automatic command-slot discovery is used only when neither is supplied.

An explicit routing key controls node selection. It does not rewrite the actual command arguments.

> **Operational safety**
>
> `routeBy` or `routeKey` must identify the same Redis Cluster slot required by the command’s real keys. An inconsistent override can deliberately send a command to the wrong node.

## **10.2 Slotless commands**

When command-slot discovery returns `undefined`, `_selectNode()` chooses among known masters using the coordinator’s shared round-robin counter.

This is node selection, not broadcast execution.

## **10.3 Replica selection**

A replica is considered only when:

* Command metadata marks the command read-only.
* The selected policy is not `master`.
* The slot route has replicas.
* At least one referenced replica exists and does not have `health === 'fail'`.

The policy names:

```txt
prefer-replica
replica
nearest-replica
latency-aware
```

all enter the same round-robin eligible-replica branch in this module.

There is no latency measurement in this selector.

## **10.4 Reply exposure**

For ordinary routed commands, the result returned by the per-node client is returned directly.

This coordinator does not independently:

* Convert Buffers to strings.
* Parse JSON.
* Remap `null`.
* Normalize Redis error messages.
* Transform successful reply shapes.

Those behaviors, where present, belong to the underlying standalone client, parser, or wrapper.

---

# **11. Lifecycle and State Model**

```txt
                         constructor
                             │
                             ▼
                            wait
                             │
                  connect() or auto-connect
                             │
                             ▼
                         connecting
                             │
                  topology discovery succeeds
                             │
                             ▼
                           ready
                             │
               ┌─────────────┼─────────────┐
               │             │             │
       refreshTopology()   commands      close()
               │                           │
               ▼                           ▼
           refreshing                   closing
               │                           │
       success or failure                  ▼
       restores ready                    closed
               │
               └─────────────► ready

All startup seeds fail:
connecting ─────────────────────────────► closed
```

## **11.1 Source-visible states**

| State        | Meaning                                                              |
| ------------ | -------------------------------------------------------------------- |
| `wait`       | Constructor completed; explicit connection has not begun             |
| `connecting` | Startup seed discovery is active                                     |
| `refreshing` | A topology refresh is active after the coordinator was already ready |
| `ready`      | A usable topology has been loaded                                    |
| `closing`    | Coordinated shutdown is active                                       |
| `closed`     | Startup failed or shutdown completed                                 |

`isConnecting()` returns `true` only for:

```txt
connecting
refreshing
```

There is no coordinator-level `reconnecting` status in this module. Node clients may emit reconnecting information, which the registry forwards as `node:reconnecting`.

## **11.2 Connection-call deduplication**

While `_connectPromise` exists, another `connect()` call receives the same active Promise.

When already ready, `connect()` resolves to the current cluster instance.

## **11.3 Refresh-call deduplication**

While `_refreshPromise` exists:

* A normal `refreshTopology()` call receives that Promise.
* `refreshTopology({ force: true })` starts another refresh task and replaces `_refreshPromise` with the newer wrapped task.

## **11.4 Shutdown semantics at a glance**

| Method           | Coordinator behavior                                                       |
| ---------------- | -------------------------------------------------------------------------- |
| `drain(options)` | Delegates drain work across registry clients and resolves `true`           |
| `close(options)` | Stops selected resources, awaits registry close, and emits `close`         |
| `quit()`         | Calls `close({ drain: true })`; it does not send Redis `QUIT` itself       |
| `disconnect()`   | Starts `close({ drain: false })` without awaiting or returning its Promise |
| `destroy()`      | Delegates to `disconnect()`                                                |

---

# **12. Minimal Quick Start**

## **Prerequisites**

* A reachable Redis Cluster.
* At least one valid startup endpoint.
* Network access to the node endpoints announced by the cluster.
* The package’s `rawnode-redis/cluster` export.

⚠️ Redis server command behavior and cluster configuration are external Redis behavior.

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
    { host: '127.0.0.1', port: 7001 },
  ],
  {
    // Register listeners before starting connection work.
    autoConnect: false,
    lazyConnect: true,
  },
);

cluster.on('error', (error) => {
  console.error('Redis Cluster error:', error);
});

cluster.on('seed:error', ({ seed, error }) => {
  console.error('Startup node failed:', seed, error);
});

cluster.on('topology:error', (error) => {
  console.error('Topology refresh failed:', error);
});

const key = 'user:{42}:name';

try {
  await cluster.connect();

  await cluster.sendCommand(
    ['SET', key, 'Ada'],
    { routeBy: key },
  );

  const value = await cluster.sendCommand(
    ['GET', key],
    { routeBy: key },
  );

  console.log('Stored value:', value);
} finally {
  await cluster.close({ drain: true });
}
```

## **What this example does**

1. Creates a coordinator without starting auto-connect.
2. Registers event listeners before any seed attempt.
3. Connects through the supplied startup nodes.
4. Discovers a topology.
5. Calculates the slot for `user:{42}:name`.
6. Routes both commands using the explicitly supplied key.
7. Awaits coordinated cleanup.

## **Why the example supplies `routeBy`**

The target source proves that `routeBy` directly invokes slot calculation.

Automatic command-key extraction is delegated to `getCommandSlot()` and will be documented from the current keyspec implementation in Chapter 5.

Using `routeBy` here keeps the minimal routing path explicit:

```txt
routeBy key
    │
    ▼
calculateSlot(key)
    │
    ▼
topology route
```

## **Return behavior**

| Layer                  | Behavior                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| RawNode Redis sends    | `SET user:{42}:name Ada`, followed by `GET user:{42}:name`, through selected node clients  |
| Redis normally replies | ⚠️ External Redis behavior: command-specific replies                                       |
| `RedisCluster` exposes | The per-node client results without additional success-result normalization in this module |

The exact Buffer/string form depends on the underlying client and parser configuration.

---

# **13. Confirmed Limitations**

| Limitation                                      | Source-grounded meaning                                                                                                               |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| No single connection                            | `connection` always returns `null`; node clients belong to the registry                                                               |
| Limited local startup-string parser             | A string is split as `host:port` only when it contains exactly one colon; this function is not a general URL or bracketed-IPv6 parser |
| No Sentinel coordination                        | `capabilities()` reports `sentinel: false`                                                                                            |
| No cross-slot atomicity                         | Pipelines and cross-slot helpers may execute multiple independent node operations                                                     |
| No latency measurement                          | `nearest-replica` and `latency-aware` use round-robin eligible-replica selection                                                      |
| No global regular Pub/Sub fan-out               | Regular subscriptions use one coordinator client                                                                                      |
| `scatter()` does not execute its command        | It returns grouped keys and indexes                                                                                                   |
| Generated methods require separate verification | `installCommandMethods()` is called, but command names must come from the current generator source                                    |
| Key extraction is delegated                     | Exact automatic key-position rules are not defined in this file                                                                       |
| Retry safety is delegated                       | Transient retries still require `canRetryAfter(error, metadata)`                                                                      |
| `capabilities()` is declarative                 | Its fields do not independently verify server configuration or version support                                                        |
| Transport security is delegated                 | `tls`, `username`, and `password` affect reported capability fields here, but connection implementation belongs to adjacent modules   |
| `quit()` is coordinator cleanup                 | It calls `close({ drain: true })`; it does not directly send `QUIT` from this module                                                  |
| `disconnect()` is fire-and-forget               | It does not expose or await the Promise returned by `close()`                                                                         |
| `destroy()` is also fire-and-forget             | It delegates to `disconnect()`                                                                                                        |
| Close should be treated as terminal             | The registry is closed during `close()` and this coordinator does not construct a replacement registry                                |
| Some objects lack explicit local close calls    | Scripts, primitives, observability, and `enterpriseStreams` are not explicitly closed in this module                                  |
| No cluster-wide rollback                        | The coordinator does not implement rollback across nodes                                                                              |
| No exactly-once guarantee                       | No such delivery or mutation guarantee is established here                                                                            |
| No benchmark guarantee                          | The module contains coordination mechanisms but establishes no throughput or latency result                                           |

> **Performance evidence boundary**
>
> No benchmark result is established by this module. Measure topology-refresh cost, routed-command latency, redirect frequency, replica-read behavior, pipeline fan-out, node-connection pressure, allocations, and event-loop delay in the deployment environment.

---

# **14. Chapter Summary**

`RedisCluster` solves the coordination problem created by Redis Cluster’s distributed and changing topology. It converts one logical client surface into topology-aware access to multiple standalone node clients.

Its central responsibilities are:

```txt
discover topology
      │
calculate or receive a slot
      │
select a master or eligible replica
      │
acquire the correct node client
      │
execute and process redirection/retry outcomes
      │
return the underlying result
```

The coordinator also provides the surrounding operational services needed to make that routing usable:

* Seed failover during startup.
* Periodic topology refresh.
* Immediate `MOVED` patching.
* Connection-affine `ASK` handling.
* Per-endpoint pipeline grouping.
* Explicit cross-slot helpers.
* Regular and sharded Pub/Sub coordination.
* Dedicated role acquisition.
* Cluster-level metrics, health, diagnostics, and shutdown.

The defining ownership rule remains:

> `RedisCluster` owns routing and coordination; `ClusterNodeRegistry` owns access to the per-node standalone clients.

Reply: “Begin Chapter 2” to continue.
