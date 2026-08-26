# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**

## **CHAPTER 7 — Read Policies, Masters, Replicas, and Coordinator Selection**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`
> Supporting current modules: `src/redis/topology/ClusterTopology.js`, `src/redis/topology/ClusterNodeRegistry.js`, `src/redis/commands/metadata.js`, `src/redis/utils/keyspec.js`, `src/redis/client.js`, `src/redis/core/connection.js`
> Source status: Current source verified for this chapter. 

# **1. Overview**

`RedisCluster` uses a **master-first routing model** with optional replica selection for commands that satisfy all of the following conditions:

1. The command is associated with a Redis Cluster slot.
2. Current command metadata marks it as read-only.
3. The effective read policy permits replica selection.
4. The slot route contains at least one replica.
5. At least one referenced replica exists in the topology and does not have the exact health value `'fail'`.

The built-in read policy is:

```txt
master
```

Four additional policy names are recognized:

```txt
prefer-replica
replica
nearest-replica
latency-aware
```

All four currently have the same executable behavior: they select eligible replicas by round-robin and fall back to the slot master when no eligible replica is available.

> **Important**
>
> `nearest-replica` and `latency-aware` are policy names only in this implementation. The selector does not measure latency, network distance, availability-zone proximity, replication lag, connection pressure, or replication offset.

The selection logic is implemented by the internal `_selectNode()` method. It is part of the coordinator’s routing machinery and is **not** a stable public API.

---

# **2. What Problem Does Read-Policy Routing Solve?**

Redis Cluster routes every keyed command through a slot owner. Each slot route identifies one master and may identify one or more replicas.

Applications may need different routing behavior for different kinds of work.

### **✔ Challenge 1 — Writes must remain master-routed**

A write must not be sent to a replica merely because a replica-oriented policy is configured.

`RedisCluster` gates replica selection on:

```js
metadata.readOnly
```

When the metadata does not mark the command read-only, the slot master is selected regardless of `readPolicy`.

### **✔ Challenge 2 — Read workloads may be eligible for replicas**

For a slotted read-only command, the application may permit an eligible replica instead of always selecting the master.

This choice can be configured as:

* A cluster-level default.
* A per-operation override.
* A pipeline-wide or scatter-operation option.

### **✔ Challenge 3 — Replicas may be absent or marked failed**

A topology route can have:

* No replica IDs.
* IDs that no longer resolve to topology nodes.
* Replicas whose topology health is exactly `'fail'`.

The coordinator must retain a usable fallback instead of requiring an eligible replica.

### **✔ Challenge 4 — Control-plane operations need a master or startup node**

Topology discovery and regular Pub/Sub coordination are not routed through the application read policy. The coordinator independently selects:

* A known master when one exists.
* A startup endpoint when no known master is currently available.

### **✔ Challenge 5 — Policy names must not be confused with stronger guarantees**

Names such as `nearest-replica` and `latency-aware` could imply dynamic measurement. The current code does not implement such measurement.

The behavior is deterministic from:

* Command metadata.
* Current topology routes.
* Exact topology health strings.
* A shared round-robin counter.

---

# **3. Responsibility Boundary**

Read routing crosses several modules, but each has a distinct role.

| Layer                                       | Responsibility                                                                     |
| ------------------------------------------- | ---------------------------------------------------------------------------------- |
| `src/redis/skins/cluster/index.js`          | Applies read-policy rules and selects a topology node                              |
| `src/redis/commands/metadata.js`            | Classifies commands, including `readOnly`                                          |
| `src/redis/utils/keyspec.js`                | Determines whether the command has a slot and validates multi-key slot consistency |
| `src/redis/topology/ClusterTopology.js`     | Stores slot routes, masters, replicas, endpoints, and topology health              |
| `src/redis/topology/ClusterNodeRegistry.js` | Creates or reuses the standalone client for the selected endpoint                  |
| `src/redis/client.js`                       | Executes the command through the selected standalone client                        |
| `src/redis/core/connection.js`              | Adds `READONLY` to bootstrap when the node client is configured as read-only       |
| Redis server                                | Controls replication, command execution, replica freshness, and server replies     |

The cluster coordinator does not independently implement replication or synchronize replica data.

---

# **4. Master and Replica Topology Model**

`ClusterTopology` stores:

```txt
nodes  → Map of node ID to topology-node record
slots  → 16,384-entry array of slot routes
```

A slot route has the effective shape:

```js
{
  master: masterNodeId,
  replicas: [replicaNodeId, ...],
  start,
  end,
}
```

The cluster selector resolves those IDs through:

```js
topology.node(id)
```

The supporting topology exposes:

```js
topology.masters()
topology.replicas(masterId?)
topology.route(slot)
topology.node(id)
```

The master and replica lists are derived from each node record’s exact `role` field. 

## **4.1 Master records**

A node is treated as a master when:

```js
node.role === 'master'
```

For slotted routing, the master is obtained from:

```js
const route = topology.route(slot);
const master = topology.node(route.master);
```

The coordinator does not apply read policy to choose between multiple masters for one slot. The slot route names one master.

## **4.2 Replica records**

A slot route contains an ordered list of replica node IDs:

```js
route.replicas
```

The cluster selector resolves this list in its stored order, removes missing nodes, and excludes nodes whose health is exactly `'fail'`.

## **4.3 Health source differs by topology command**

The current topology parsers populate health differently:

| Topology source         | Replica health behavior                                                 |
| ----------------------- | ----------------------------------------------------------------------- |
| `CLUSTER SLOTS`         | Parsed nodes are assigned `health: 'online'` locally                    |
| `CLUSTER SHARDS`        | The announced health value is retained, with `'online'` as the fallback |
| Immediate `MOVED` patch | The redirected master is assigned `health: 'online'`                    |

`CLUSTER SHARDS` also parses a replica’s `replicationOffset`, but the cluster selector does not use it when choosing a replica. 

> **Topology health is not registry health**
>
> Replica eligibility examines the topology node’s `health` field. It does not call the standalone client’s `health()` method or inspect the registry snapshot before selecting the node.

---

# **5. The `readPolicy` Option**

## **5.1 Built-in default**

The constructor establishes:

```js
readPolicy: 'master'
```

This makes master-only command selection the default.

## **5.2 Construction-time precedence**

The effective stored cluster-level option is resolved in this order:

```txt
built-in 'master'
       │
       ▼
top-level options.readPolicy
       │
       ▼
options.cluster.readPolicy
when the nested value is not undefined
```

```js
const cluster = createCluster(nodes, {
  readPolicy: 'master',

  cluster: {
    readPolicy: 'prefer-replica',
  },
});
```

The effective stored value in this example is:

```txt
prefer-replica
```

## **5.3 Operation-time precedence**

The internal selector resolves the runtime policy using:

```js
String(
  options.readPolicy ||
  this.options.readPolicy ||
  'master'
).toLowerCase();
```

The precedence is therefore:

1. Truthy per-operation `options.readPolicy`.
2. Truthy stored cluster-level `this.options.readPolicy`.
3. `'master'`.

## **5.4 Falsey-value behavior**

Because the runtime expression uses `||`, falsey values do not act as explicit per-command overrides.

Given a cluster configured with:

```js
readPolicy: 'prefer-replica'
```

these values do **not** force master routing:

```js
{ readPolicy: '' }
{ readPolicy: null }
{ readPolicy: false }
{ readPolicy: 0 }
```

They fall back to the cluster-level policy.

Use the explicit string:

```js
{ readPolicy: 'master' }
```

to force master routing for one operation.

## **5.5 Case and whitespace**

The policy is lowercased, so these are equivalent:

```txt
master
MASTER
Master
```

The value is not trimmed.

Therefore:

```txt
" master "
```

is an unrecognized policy and falls through to master selection rather than matching the explicit `master` branch.

## **5.6 No constructor validation**

The constructor does not validate `readPolicy` against an allowed-value list.

An unrecognized truthy value is stored and reported by `capabilities()`, but the selector falls through to the master.

---

# **6. Read-Policy Matrix**

| Effective policy  | Slotted read-only command with an eligible replica | No eligible replica | Write or non-read-only command | Slotless command   |
| ----------------- | -------------------------------------------------- | ------------------- | ------------------------------ | ------------------ |
| `master`          | Master                                             | Master              | Master                         | Round-robin master |
| `prefer-replica`  | Round-robin replica                                | Master              | Master                         | Round-robin master |
| `replica`         | Round-robin replica                                | Master              | Master                         | Round-robin master |
| `nearest-replica` | Round-robin replica                                | Master              | Master                         | Round-robin master |
| `latency-aware`   | Round-robin replica                                | Master              | Master                         | Round-robin master |
| Any other value   | Master                                             | Master              | Master                         | Round-robin master |

> **`replica` is not strict**
>
> The `replica` policy does not reject when no replica is eligible. It has the same master fallback as the other replica-oriented policy names.

---

# **7. Node-Selection Algorithm**

```txt
_selectNode(slot, metadata, options)
              │
              ▼
     Is topology loaded?
              │
      no ─────┴────► REDIS_CLUSTER_TOPOLOGY_MISSING
              │
             yes
              │
              ▼
       Is slot undefined?
              │
      ┌───────┴────────┐
      │                │
     yes               no
      │                │
      ▼                ▼
get all masters    topology.route(slot)
      │                │
no masters?        no route?
      │                │
      ▼                ▼
MASTER_MISSING     SLOT_UNMAPPED
      │                │
      ▼                ▼
round-robin        resolve route master
master                   │
                         ▼
               metadata.readOnly?
                    │         │
                   no        yes
                    │         │
                    ▼         ▼
                  master   policy === master?
                              │
                       yes ───┴───► master
                              │
                             no
                              │
                              ▼
                    route has replicas?
                         │          │
                        no         yes
                         │          │
                         ▼          ▼
                       master   resolve replicas
                                    │
                            remove missing nodes
                            remove health === fail
                                    │
                              any remain?
                               │       │
                              no      yes
                               │       │
                               ▼       ▼
                            master   recognized
                                     replica policy?
                                      │       │
                                     no      yes
                                      │       │
                                      ▼       ▼
                                    master  round-robin
                                            replica
```

The entire decision is local to the current topology and command metadata. No Redis command is sent merely to choose the node. 

---

# **8. The Command-Metadata Gate**

Replica selection begins only when:

```js
metadata?.readOnly
```

is truthy.

`RedisCluster` obtains this metadata before routing:

```js
const metadata = getCommandMetadata(args);
```

The current metadata implementation classifies commands by normalized command name. Its read-only set includes commands such as:

```txt
GET
MGET
HGET
HGETALL
LRANGE
SMEMBERS
ZRANGE
EXISTS
TYPE
TTL
XREAD
XRANGE
SCAN
INFO
PING
ROLE
```

The metadata implementation explicitly does **not** mark these command families read-only:

```txt
SCRIPT
FUNCTION
CLUSTER
SENTINEL
```

even though their command names appear in its base read-only set. 

## **8.1 Metadata is static client classification**

The coordinator does not dynamically ask Redis whether a command is read-only.

It does not use:

```txt
COMMAND INFO
COMMAND DOCS
server module metadata
runtime command flags
```

for node selection.

An unknown command is not treated as read-only merely because the application intends to use it as a read.

## **8.2 Read policy cannot make a write replica-eligible**

This command remains master-routed:

```js
await cluster.sendCommand(
  ['SET', 'profile:{42}', 'updated'],
  {
    routeBy: 'profile:{42}',
    readPolicy: 'replica',
  },
);
```

The policy cannot override `metadata.readOnly === false`.

## **8.3 Connection-scoped and control commands**

Command metadata and key extraction are separate concerns.

A command may be classified read-only but have no routing slot. The slotless branch selects a master before the replica-policy branch is reached.

---

# **9. Slotless Commands Always Use Masters**

When slot calculation produces:

```js
undefined
```

the selector does not inspect:

```txt
metadata.readOnly
readPolicy
route.replicas
```

It instead performs:

```js
const masters = topology.masters();
return masters[_roundRobin++ % masters.length];
```

## **9.1 Consequences**

A slotless command is:

* Routed to one master.
* Not broadcast.
* Not routed to a replica.
* Rotated across known masters using the shared round-robin counter.

This remains true even when the command metadata marks the command read-only.

## **9.2 No known master**

When a slotless command is routed while the topology contains no masters, the selector rejects with:

```txt
Redis Cluster has no known master nodes.
```

and code:

```txt
REDIS_CLUSTER_MASTER_MISSING
```

---

# **10. Slotted Commands**

For a defined slot, `RedisCluster` first obtains:

```js
const route = topology.route(slot);
```

## **10.1 Missing route**

When no route exists, it rejects with:

```txt
No Redis Cluster node is mapped for slot <slot>.
```

and code:

```txt
REDIS_CLUSTER_SLOT_UNMAPPED
```

This can occur when incomplete topology is permitted and a command targets one of the missing slots.

## **10.2 Master resolution**

The route’s master is resolved before policy evaluation:

```js
const master = topology.node(route.master);
```

The normal topology parsers create route records referencing parsed nodes.

The selector itself does not perform an explicit null check after resolving the master. It relies on topology consistency.

## **10.3 Write path**

For a command whose metadata is not read-only:

```txt
slot route master
        │
        ▼
selected standalone client
```

No replica list is examined.

## **10.4 Read path**

For a read-only command:

```txt
slot route
    │
    ├─ policy master ─► master
    │
    ├─ no replicas ───► master
    │
    ├─ no eligible replicas ─► master
    │
    ├─ recognized replica policy ─► round-robin replica
    │
    └─ unknown policy ─► master
```

---

# **11. Replica Eligibility**

The source constructs the eligible list as:

```js
const replicas = route.replicas
  .map((id) => this.topology.node(id))
  .filter((node) => node && node.health !== 'fail');
```

A replica ID is eligible when:

1. It resolves to a topology node.
2. Its topology health is not the exact string `'fail'`.

## **11.1 Exact health comparison**

The comparison is case-sensitive:

```js
node.health !== 'fail'
```

The selector does not normalize health text before comparison.

## **11.2 Checks not performed**

Replica eligibility does not currently inspect:

| Signal                                |                       Used by selection? |
| ------------------------------------- | ---------------------------------------: |
| Topology node exists                  |                                      Yes |
| Topology health equals exact `'fail'` |                            Yes, excluded |
| Node role revalidated as `replica`    |      No additional check in the selector |
| Replication offset                    |                                       No |
| Replication lag                       |                                       No |
| Round-trip latency                    |                                       No |
| Region or availability zone           |                                       No |
| Endpoint proximity                    |                                       No |
| Standalone client readiness           | No, client acquisition happens afterward |
| Registry client health                |                                       No |
| Connection-pool pressure              |                                       No |
| Recent command errors                 |                                       No |
| Replica priority                      |                                       No |
| User-defined weights                  |                                       No |

## **11.3 SLOTS topology limitation**

`CLUSTER SLOTS` nodes are assigned:

```txt
health: online
```

by the local parser.

Consequently, replica health filtering provides no server-announced failure distinction for replicas discovered solely through that parser.

## **11.4 SHARDS topology**

`CLUSTER SHARDS` can supply a health value and replication offset.

Only the health value participates in this selector, and only through the exact `'fail'` comparison.

---

# **12. Round-Robin Selection**

The coordinator initializes one shared internal cursor:

```js
this._roundRobin = 0;
```

Replica selection uses:

```js
replicas[this._roundRobin++ % replicas.length]
```

Slotless master selection uses the same cursor.

## **12.1 Shared cursor**

The same `_roundRobin` field is used for:

* Slotless master selection.
* Eligible replica selection.
* Known-master coordinator selection.
* Startup-endpoint coordinator fallback.

It is not maintained separately by:

* Slot.
* Master.
* Replica set.
* Read policy.
* Command.
* Topology generation.

## **12.2 Cross-operation effects**

A topology refresh or regular subscription that selects a coordinator master can advance the cursor used by a later replica read.

Similarly, a slotless command can affect which eligible replica is selected by the next slotted read.

```txt
slotless command
      │ advances shared cursor
      ▼
next replica-eligible read
      │
      ▼
candidate index changes
```

## **12.3 Candidate ordering**

The modulo operation uses the order supplied by the current topology:

* `masters()` returns master nodes in the topology Map’s iteration order.
* A route’s replica list retains its stored order.
* The coordinator does not sort candidates by endpoint, node ID, health, offset, or latency.

## **12.4 No sticky replica**

A key is not pinned to one replica.

Repeated reads for the same slot can rotate among eligible replicas as the shared cursor changes.

---

# **13. Policy-Name Semantics**

## **13.1 `master`**

```txt
Read-only slotted commands → master
Writes                     → master
Slotless commands          → round-robin master
```

This is the built-in policy.

## **13.2 `prefer-replica`**

```txt
Eligible replica exists → round-robin replica
Otherwise               → master
```

Fallback occurs while selecting from topology state.

It does not mean that a failed attempt to connect to the chosen replica is automatically replayed against the master.

## **13.3 `replica`**

The current implementation treats `replica` exactly like `prefer-replica`.

It is not replica-only and does not reject merely because no eligible replica exists.

## **13.4 `nearest-replica`**

The current implementation performs no nearest-node calculation.

It uses:

```js
replicas[_roundRobin++ % replicas.length]
```

## **13.5 `latency-aware`**

The current implementation does not:

* Measure command latency.
* Measure connection RTT.
* Maintain latency histograms per node.
* Compare endpoint distances.
* Read registry health or pressure.

It uses the same round-robin branch as the other replica-oriented policies.

## **13.6 Unrecognized policy**

Any unrecognized policy silently returns the master after replica eligibility has been evaluated.

No configuration error or warning is emitted.

---

# **14. Replica Client Acquisition**

After node selection, the routed command path asks the registry for the selected node:

```js
client = await registry.get(node, {
  readOnly: node.role === 'replica',
});
```

A normally selected replica therefore reaches the registry with:

```txt
readOnly: true
```

The registry constructs a standalone node client with:

```js
{
  ...endpoint,
  driver: 'standalone',
  autoConnect: false,
  lazyConnect: true,
  role: 'replica',
  readOnly: true,
  publisher: {
    enabled: false,
  },
}
```

It then explicitly awaits the standalone client’s `connectAsync()`. 

## **14.1 Existing client reuse**

Registry clients are keyed by endpoint identity.

When a non-closed client already exists for the endpoint, the registry returns it before constructing a new option object.

This means node role and `readOnly` are creation-time settings for that registry client. A reused client is not explicitly reconfigured by `ClusterNodeRegistry.get()` merely because the current topology node record now has a different role.

## **14.2 Connection failure**

When a selected replica client cannot connect, the registry:

1. Removes it from the registry maps.
2. Calls its `disconnect()` method when available.
3. Rejects with:

```txt
REDIS_CLUSTER_NODE_CONNECT_FAILED
```

The cluster selector does not immediately choose another replica or the master within the same selection call.

The error proceeds through the routed command’s normal error and retry handling.

---

# **15. Replica Bootstrap and `READONLY`**

The registry’s `readOnly: true` option reaches the standalone `RawNodeRedis` client and its `RedisConnection`.

During connection bootstrap, `RedisConnection` adds:

```txt
READONLY
```

when:

```js
this.options.readOnly === true
```

The command is sent before the standalone connection enters its `ready` state. 

## **15.1 Request and reply separation**

| Layer                  | Behavior                                                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends    | `READONLY` during bootstrap of a client created for a replica                                                               |
| Redis normally replies | ⚠️ External Redis behavior: normally an acknowledgement or an error                                                         |
| RawNode Redis exposes  | The bootstrap reply is not returned as the application command result; successful bootstrap contributes to client readiness |

## **15.2 Bootstrap failure**

The `READONLY` bootstrap command is not marked optional by the current connection implementation.

If Redis rejects it:

1. Connection bootstrap fails.
2. The standalone client’s connection attempt rejects.
3. `ClusterNodeRegistry` wraps that failure as `REDIS_CLUSTER_NODE_CONNECT_FAILED`.

## **15.3 Reconnection**

The standalone client retains its `readOnly` option.

A later transport bootstrap can therefore send `READONLY` again as part of reconnecting that client.

⚠️ The exact Redis-side behavior and support for `READONLY` are external Redis behavior.

---

# **16. Normal Command Request and Reply**

Once the selected node client is ready, the cluster sends the original command through it.

| Layer                  | Behavior                                                                                 |
| ---------------------- | ---------------------------------------------------------------------------------------- |
| RawNode Redis selects  | Master or eligible replica according to slot, metadata, policy, and topology             |
| RawNode Redis sends    | The original command array through the selected standalone client                        |
| Redis normally replies | ⚠️ External Redis behavior: the command-specific reply or error                          |
| `RedisCluster` exposes | The standalone client’s command result without read-policy-specific result normalization |

Read policy changes node placement. It does not change:

* Buffer-versus-string conversion.
* Redis `null` handling.
* Array shaping.
* RESP parsing.
* Command-specific result types.

Those behaviors belong to the underlying standalone client and protocol configuration.

---

# **17. Coordinator-Client Selection**

`RedisCluster` also contains a distinct internal client-selection path for coordinator work:

```js
_coordinatorClient()
```

🔒 **Internal / unstable API:** this method is not a public node-selection interface.

## **17.1 Coordinator algorithm**

```txt
_coordinatorClient()
         │
         ▼
Neither ready nor connecting?
         │
       yes ─► await connect()
         │
         ▼
Current topology has masters?
         │
   ┌─────┴─────┐
   │           │
  yes          no
   │           │
   ▼           ▼
round-robin   round-robin
known master  startup endpoint
   │           │
   ▼           ▼
registry.get  registry.getByEndpoint
              role: topology
```

The coordinator selection path never selects a replica and never reads `readPolicy`. 

## **17.2 No permanent coordinator**

The first startup seed does not become a permanently pinned coordinator.

After topology discovery, coordinator work rotates across current masters through the same shared round-robin cursor.

## **17.3 Uses in this module**

The coordinator client is used for:

* A full topology refresh when `refreshTopology()` was not given an explicit client.
* Regular channel subscriptions.
* Regular pattern subscriptions.
* Regular JSON channel subscriptions.
* Regular JSON pattern subscriptions.

Initial startup is different: the seed loop supplies its current topology-role seed client directly to the startup refresh.

## **17.4 One coordinator per call**

One invocation selects one master or startup endpoint.

The internal helper does not:

* Query all masters concurrently.
* Retry each master in sequence.
* Compare master health.
* Use replicas.
* Prefer the original startup seed.
* Measure latency.

If registry acquisition of the selected coordinator fails, that call rejects.

## **17.5 Not the public `connection` getter**

The coordinator client is an internal, operation-specific choice.

The public cluster getter remains:

```js
cluster.connection === null
```

There is no single permanent connection representing the complete cluster.

---

# **18. Where Read Policy Applies**

| Public surface                       |      Uses read policy? | Selection behavior                                                               |
| ------------------------------------ | ---------------------: | -------------------------------------------------------------------------------- |
| `sendCommand()`                      |                    Yes | Replica eligible only for a slotted metadata-read-only command                   |
| `sendCommandToKey()`                 |                    Yes | Explicit key supplies the slot; metadata still controls replica eligibility      |
| `pipeline(commands, options)`        |                    Yes | Policy is evaluated independently for each command                               |
| Pipeline builder `exec(options)`     |                    Yes | Delegates to `pipeline()` with merged execution options                          |
| `scatter(command, keys, options)`    |                    Yes | Metadata is derived from `[command, key]` for each key                           |
| `mgetAcrossSlots()`                  |                    Yes | Uses `MGET` metadata and can choose replicas                                     |
| `existsAcrossSlots()`                |                    Yes | Uses `EXISTS` metadata and can choose replicas                                   |
| `delAcrossSlots()`                   | Effectively no replica | `DEL` is not read-only, so groups use masters                                    |
| `unlinkAcrossSlots()`                | Effectively no replica | `UNLINK` is not read-only, so groups use masters                                 |
| `publish()`                          |             No replica | `PUBLISH` is not read-only                                                       |
| `spublish()`                         |             No replica | `SPUBLISH` is not read-only and is explicitly routed by channel                  |
| `acquireRole()`                      |                     No | Forces `{ readOnly: false }` and `readPolicy: 'master'`                          |
| `withRole()`                         |                     No | Delegates to `acquireRole()`                                                     |
| `ssubscribe()`                       |                     No | Explicitly selects the channel slot master                                       |
| `ssubscribeJSON()`                   |                     No | Explicitly selects the channel slot master                                       |
| Regular `subscribe()` family         |                     No | Uses a coordinator master or startup endpoint                                    |
| `refreshTopology()`                  |                     No | Uses an explicit client, coordinator master, or startup endpoint                 |
| `forEachNode()`                      |                     No | Filters topology nodes by `options.roles`; it does not consult `readPolicy`      |
| `multi()` / `transaction()` / `tx()` |              Delegated | Returns `TransactionChain`; its complete routing contract belongs to that module |

---

# **19. Per-Command Overrides**

A cluster-level replica policy can be overridden for one command.

```js
const value = await cluster.sendCommand(
  ['GET', 'account:{42}:profile'],
  {
    routeBy: 'account:{42}:profile',
    readPolicy: 'master',
  },
);
```

The explicit `'master'` string ensures the slot master is selected.

Conversely, a cluster configured for master reads can permit replicas for one eligible command:

```js
const value = await cluster.sendCommand(
  ['GET', 'account:{42}:profile'],
  {
    routeBy: 'account:{42}:profile',
    readPolicy: 'prefer-replica',
  },
);
```

This remains conditional on the current slot route containing an eligible replica.

## **19.1 Route override and read policy are independent**

`routeBy` or `routeKey` determines the slot.

`readPolicy` determines whether the selected slot route may use an eligible replica.

```txt
routeBy / routeKey
        │
        ▼
      slot
        │
        ▼
master or eligible replica
according to metadata + readPolicy
```

An incorrect route override can select the wrong slot regardless of which read policy is used.

---

# **20. Master-Only Example**

## **Prerequisites**

* A reachable Redis Cluster.
* At least one valid startup endpoint.
* Application access to every endpoint announced or mapped by the cluster.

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
    readPolicy: 'master',
  },
);

cluster.on('error', (error) => {
  console.error('Redis Cluster error:', error);
});

cluster.on('node:error', ({ id, error }) => {
  console.error(`Redis node ${id} failed:`, error);
});

const key = 'profile:{42}';

try {
  await cluster.connect();

  await cluster.sendCommand(
    ['SET', key, 'active'],
    {
      routeBy: key,
    },
  );

  const value = await cluster.sendCommand(
    ['GET', key],
    {
      routeBy: key,
    },
  );

  console.log('GET result:', value);
} finally {
  await cluster.close({
    drain: true,
  });
}
```

## **Behavior**

* `SET` is master-routed because it is not read-only.
* `GET` is master-routed because the policy is `master`.
* Successful results are passed through from the selected standalone client.
* The example awaits cluster-wide cleanup.

---

# **21. Replica-Preferred Reads With a Per-Command Master Override**

## **Prerequisites**

* A reachable Redis Cluster whose current topology includes replicas.
* Replica endpoints reachable by the application.
* Redis configuration permitting replica reads.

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
    readPolicy: 'prefer-replica',
  },
);

cluster.on('error', (error) => {
  console.error('Redis Cluster error:', error);
});

cluster.on('node:error', ({ id, error }) => {
  console.error(`Redis node ${id} failed:`, error);
});

const key = 'session:{17}';

try {
  await cluster.connect();

  // Still master-routed: readPolicy cannot make a write replica-eligible.
  await cluster.sendCommand(
    ['SET', key, 'ready'],
    {
      routeBy: key,
      readPolicy: 'replica',
    },
  );

  // Eligible for a replica. It falls back to the master when no eligible
  // replica is present in the current route.
  const replicaEligibleResult = await cluster.sendCommand(
    ['GET', key],
    {
      routeBy: key,
    },
  );

  // Explicit master-routed read for this operation.
  const masterResult = await cluster.sendCommand(
    ['GET', key],
    {
      routeBy: key,
      readPolicy: 'master',
    },
  );

  console.log({
    replicaEligibleResult,
    masterResult,
  });
} finally {
  await cluster.close({
    drain: true,
  });
}
```

## **Limitations**

* A successful result does not identify the selected node.
* `prefer-replica` may still use the master.
* Replica freshness and replication lag are external Redis behavior.
* The two returned values are not guaranteed by this module to represent the same replication instant.

---

# **22. Pipeline Read Policy**

A direct pipeline applies one options object to all its commands, but metadata is evaluated separately for every command.

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
    readPolicy: 'master',
  },
);

cluster.on('error', console.error);

try {
  await cluster.connect();

  const replies = await cluster.pipeline(
    [
      ['GET', 'user:{1}:name'],
      ['SET', 'user:{2}:state', 'active'],
      ['GET', 'user:{2}:state'],
    ],
    {
      readPolicy: 'prefer-replica',
    },
  );

  console.log(replies);
} finally {
  await cluster.close({
    drain: true,
  });
}
```

The routing behavior is:

| Command      | Metadata gate | Potential destination               |
| ------------ | ------------- | ----------------------------------- |
| First `GET`  | Read-only     | Eligible replica or master fallback |
| `SET`        | Not read-only | Master                              |
| Second `GET` | Read-only     | Eligible replica or master fallback |

Commands selected for different endpoints are later partitioned into different node groups.

Pipeline execution details are documented separately from the selector itself.

---

# **23. Forced Redirects and Read Policy**

A normal command attempt uses read-policy selection.

A forced redirection attempt does not.

After `MOVED` or `ASK`, the routed loop constructs a synthetic node with:

```js
{
  id: endpointId(forcedEndpoint),
  endpoint: forcedEndpoint,
  role: 'master',
}
```

The retry is sent to that forced endpoint without re-evaluating the normal master-versus-replica policy.

## **23.1 `MOVED` topology nuance**

The supporting `withMoved()` topology operation replaces the slot master but preserves the slot’s existing replica-ID list:

```js
replicas: current?.replicas || []
```

Until the later full topology refresh completes, a subsequent replica-eligible read can therefore still consider those preserved replica IDs. 

## **23.2 Transient retries**

After an approved transient retry, the coordinator clears the forced endpoint and ASK state.

The next attempt returns to normal topology and read-policy selection.

---

# **24. Replica Fallback Semantics**

Master fallback occurs only in specific selection conditions.

| Condition                                          | Result                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------- |
| Policy is `master`                                 | Master                                                           |
| Command metadata is not read-only                  | Master                                                           |
| Slot route has no replicas                         | Master                                                           |
| All replica IDs are missing                        | Master                                                           |
| All resolved replicas have `health === 'fail'`     | Master                                                           |
| Policy is unrecognized                             | Master                                                           |
| Policy is `replica` but no eligible replica exists | Master                                                           |
| Chosen replica later fails to connect              | Command rejects; no immediate selector-level master fallback     |
| Chosen replica returns an ordinary terminal error  | Command rejects unless redirect/transient handling permits retry |
| Command has no slot                                | Round-robin master                                               |

> **Selection fallback is not attempt fallback**
>
> The selector falls back before a node client is acquired when no eligible topology replica exists. It does not automatically retry the master merely because the chosen replica client later fails.

---

# **25. Why a Replica Policy May Still Select a Master**

| Observation                                         | Source-backed explanation                                                                             |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `GET` used a master                                 | The slot route had no eligible replica                                                                |
| `GET` used a master                                 | The operation explicitly set `readPolicy: 'master'`                                                   |
| A read-oriented command used a master               | It had no routing slot, so the slotless master branch was used                                        |
| A custom command used a master                      | Current metadata did not classify it as read-only                                                     |
| `replica` used a master                             | `replica` has master fallback                                                                         |
| `latency-aware` used a master                       | No eligible replica existed, or the policy value was not an exact recognized string after lowercasing |
| A falsey per-command value did not force master     | Falsey values fall back to the cluster-level policy                                                   |
| `" replica "` used a master                         | The policy is lowercased but not trimmed                                                              |
| All replicas looked usable in an external dashboard | The selector uses its current topology snapshot, not that dashboard                                   |
| A selected replica failed instead of falling back   | Connection failure occurs after selection; no immediate fallback is implemented                       |

---

# **26. Coordinator Selection Versus Read Selection**

These two selection paths serve different purposes.

| Dimension            | Command read selection                      | Coordinator selection                |
| -------------------- | ------------------------------------------- | ------------------------------------ |
| Input                | Slot, command metadata, options             | Current lifecycle and topology       |
| Can select a replica | Yes, for eligible reads                     | No                                   |
| Uses `readPolicy`    | Yes                                         | No                                   |
| Slot-aware           | Yes for slotted commands                    | No                                   |
| Slotless behavior    | Round-robin master                          | Not applicable                       |
| No known master      | Slotless command rejects                    | Falls back to a startup endpoint     |
| Public method        | No; internal machinery                      | No; internal machinery               |
| Typical users        | Routed commands, pipelines, scatter helpers | Topology refresh and regular Pub/Sub |

Neither internal selector is exposed as a public “choose node” API.

---

# **27. Observability and Inspection**

## **27.1 `capabilities()`**

The reported capability object includes:

```js
{
  readPolicy: this.options.readPolicy,
}
```

This is the stored cluster-level configuration value.

It does not report:

* A per-command override.
* The node selected for the latest command.
* Replica selection counts.
* Replica fallback counts.
* Whether eligible replicas currently exist.

## **27.2 `topology.snapshot()`**

Topology snapshots expose node records containing:

```txt
id
role
masterId
endpoint
announced
health
```

They can be used to inspect which masters and replicas are present in the current snapshot.

They do not identify which node handled a successful command.

## **27.3 `registry.snapshot()`**

The registry snapshot reports instantiated clients and their delegated readiness and health information.

The selector does not consult that snapshot before choosing a topology node.

## **27.4 Route history**

A terminal routed-command error may contain `routeHistory`, including attempted endpoint IDs.

Current route-history entries do not contain:

```txt
node role
effective read policy
replica fallback reason
```

## **27.5 No selection event**

The cluster does not emit events named:

```txt
replica:selected
master:selected
read:routed
read:fallback
```

Node lifecycle events indicate connection activity, not per-command selection.

---

# **28. Error Inventory**

| Error / Code                                                                              | Trigger                                                           | Public delivery                                       | Notes                                                    |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------- |
| `Redis Cluster topology is not loaded.` / `REDIS_CLUSTER_TOPOLOGY_MISSING`                | Selection begins without `this.topology`                          | Rejected public operation Promise                     | The internal selector throws inside an async public path |
| `Redis Cluster has no known master nodes.` / `REDIS_CLUSTER_MASTER_MISSING`               | Slotless selection finds no masters                               | Rejected Promise                                      | Replica policy is not consulted                          |
| `No Redis Cluster node is mapped for slot <slot>.` / `REDIS_CLUSTER_SLOT_UNMAPPED`        | No route for the selected slot                                    | Rejected Promise                                      | Possible with accepted incomplete topology               |
| `Failed to connect to Redis Cluster node <id>: ...` / `REDIS_CLUSTER_NODE_CONNECT_FAILED` | Registry cannot connect the selected master or replica client     | Rejected or subsequently wrapped command Promise      | No immediate alternate-replica or master fallback        |
| `Redis bootstrap failed during READONLY: ...` / `REDIS_BOOTSTRAP_FAILED`                  | Replica client’s `READONLY` bootstrap command fails               | Wrapped by the registry as node-connect failure       | Cause originates from the standalone connection          |
| Redis `READONLY ...` error                                                                | Redis reports a read-only-node condition during command execution | ⚠️ External Redis error; may enter transient handling | Exact message and server conditions are external         |

No dedicated error code represents:

```txt
no replica available
replica policy fell back to master
latency data unavailable
nearest replica unavailable
```

---

# **29. Consistency and Operational Safety**

## **29.1 Replica freshness**

⚠️ **External Redis behavior:** a replica can lag behind its master.

This coordinator does not establish:

* Read-after-write consistency from replica-routed reads.
* Monotonic reads.
* A maximum replication-lag bound.
* Session affinity.
* Causal consistency.
* Quorum reads.
* Synchronous replication.

## **29.2 `master` policy is routing, not a transaction guarantee**

Selecting the slot master does not create:

* A transaction.
* A lock.
* Cross-command atomicity.
* Cross-slot atomicity.
* Rollback behavior.

## **29.3 Policy is not authorization**

`readPolicy` controls client-side node selection. It is not an access-control mechanism.

Actual Redis authentication, authorization, and command permissions belong to the underlying connections and Redis server configuration.

## **29.4 Endpoint trust**

Replica endpoints originate from cluster topology replies and may pass through the configured endpoint mapper.

Read policy does not validate network trust, certificate identity, address range, or endpoint ownership.

## **29.5 Failed replicas**

The exact topology health value `'fail'` is excluded, but other health values remain eligible.

Applications requiring stricter health, locality, or lag rules cannot express them through the current `readPolicy` strings.

---

# **30. Performance Characteristics**

The selector uses different data paths depending on the command.

| Path                             | Source-visible work                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------------------ |
| Slotted master command           | One slot-array route lookup and one topology-node Map lookup                                     |
| Slotted replica-eligible command | Route lookup, master lookup, replica-ID mapping/filtering, and one modulo operation              |
| Slotless command                 | Builds the current master array and selects one entry by modulo                                  |
| Coordinator selection            | Builds the current master array, or selects from startup nodes                                   |
| Replica connection               | Registry endpoint lookup; creates and connects a standalone client only when one is not reusable |

For a slot with `R` replica IDs, eligibility filtering performs work proportional to `R`.

`topology.masters()` constructs an array by filtering all topology nodes, so slotless and coordinator master selection perform work proportional to the number of topology nodes.

The implementation does not run latency probes as part of selection.

> No benchmark result is established by this module. Measure topology-refresh cost, routed-command latency, redirect frequency, replica-read behavior, pipeline fan-out, node-connection pressure, allocations, and event-loop delay in the deployment environment.

---

# **31. Confirmed Limitations**

| Limitation                                   | Source-grounded behavior                                                                    |
| -------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Master-only default                          | The built-in `readPolicy` is `'master'`                                                     |
| No strict replica-only policy                | `replica` falls back to master                                                              |
| Replica policy applies only to slotted reads | Slotless commands always use masters                                                        |
| Static metadata gate                         | Replica eligibility depends on `getCommandMetadata()`, not runtime server metadata          |
| No latency measurement                       | `nearest-replica` and `latency-aware` use round-robin                                       |
| No locality awareness                        | Region, zone, hostname, and network distance are ignored                                    |
| No lag awareness                             | Replication offset and lag are not considered                                               |
| Exact health filter only                     | Only `health === 'fail'` is excluded                                                        |
| SLOTS health is locally assigned             | SLOTS nodes are created with `health: 'online'`                                             |
| No registry-health precheck                  | Client readiness and pressure are not examined before selection                             |
| Shared round-robin cursor                    | Slotless, replica, coordinator-master, and startup-seed rotations affect one another        |
| No per-slot stickiness                       | Repeated reads for one key can rotate among replicas                                        |
| No weighting                                 | All eligible replicas in a route are treated equally                                        |
| No custom selector callback                  | The target accepts policy strings, not a user-defined selection function                    |
| No immediate connection-failure fallback     | A chosen replica connection failure rejects rather than automatically trying master         |
| No successful-route metadata                 | Successful command results do not identify the selected node                                |
| No selection events                          | Master/replica choices are not emitted as events                                            |
| Falsey override caveat                       | A falsey per-operation policy falls back to the cluster-level policy                        |
| No whitespace normalization                  | Leading or trailing policy whitespace makes the value unrecognized                          |
| Unknown policies silently use master         | No validation error is raised                                                               |
| Coordinator ignores read policy              | Topology refresh and regular Pub/Sub use masters or startup endpoints                       |
| Role acquisition forces master               | Dedicated cluster roles do not use replica read selection                                   |
| MOVED preserves old replica IDs temporarily  | Immediate slot patching retains the existing replica list until a full refresh replaces it  |
| Registry reuse is endpoint-based             | A reused endpoint client is not explicitly rebuilt merely because its topology role changes |
| Replica consistency is external              | No freshness or read-after-write guarantee is established                                   |

---

# **32. Chapter Summary**

The read-selection model can be reduced to:

```txt
Does the command have a slot?
        │
   no ──┴──► round-robin master
        │
       yes
        │
        ▼
Does metadata mark it read-only?
        │
   no ──┴──► slot master
        │
       yes
        │
        ▼
Is the policy replica-oriented?
        │
   no ──┴──► slot master
        │
       yes
        │
        ▼
Does the route contain an existing replica
whose health is not exactly 'fail'?
        │
   no ──┴──► slot master
        │
       yes
        │
        ▼
round-robin eligible replica
```

The defining rules are:

* `master` is the built-in default.
* Writes remain master-routed under every policy.
* Slotless commands are always distributed across known masters.
* `prefer-replica`, `replica`, `nearest-replica`, and `latency-aware` currently share one round-robin replica branch.
* Every replica-oriented policy falls back to the master when the topology provides no eligible replica.
* `replica` is not strict replica-only routing.
* The selector excludes only topology nodes whose exact health is `'fail'`.
* Replication offset, lag, RTT, locality, registry pressure, and client health do not affect selection.
* A replica standalone client is created with `readOnly: true`, causing `READONLY` to be included in its connection bootstrap.
* One shared counter coordinates replica, slotless-master, coordinator-master, and startup-seed rotation.
* Topology refresh and regular Pub/Sub use an internal master-or-seed coordinator path rather than the application read policy.
* A selected replica’s later connection failure does not trigger an immediate master fallback.
* Replica freshness and consistency remain external Redis behavior.

Reply: “Begin Chapter 8” to continue.
